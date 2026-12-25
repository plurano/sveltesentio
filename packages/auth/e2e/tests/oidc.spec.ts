import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { expect, test as base, type Page } from '@playwright/test';
import { settleWebVitals, webVitalsFixtures } from '../../../../tools/e2e-vitals/web-vitals.ts';

const test = base.extend<{ webVitals: void }>(webVitalsFixtures);

const PROVIDER = 'https://id.example';
const LIFETIME_S = 300;
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function idToken(nonce: string): string {
	const now = Math.floor(Date.now() / 1000);
	const claims = { iss: PROVIDER, aud: 'e2e', sub: 'alice', iat: now, exp: now + LIFETIME_S };
	const signed = `${encode({ alg: 'RS256', kid: 'k1' })}.${encode({ ...claims, nonce })}`;
	return `${signed}.${sign('sha256', Buffer.from(signed), privateKey).toString('base64url')}`;
}

/** The authorization request the page built, as the provider would receive it. */
async function authorization(page: Page): Promise<URLSearchParams> {
	const url = await page.getByTestId('sign-in').getAttribute('data-authorization-url');
	return new URL(url ?? '').searchParams;
}

/** Answers as the provider: checks the PKCE verifier, then issues a token with `nonce`. */
async function serveProvider(page: Page, nonce?: string): Promise<void> {
	const headers = { 'access-control-allow-origin': '*' };
	await page.route(`${PROVIDER}/jwks`, (route) => {
		const key = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
		return route.fulfill({ headers, json: { keys: [key] } });
	});
	await page.route(`${PROVIDER}/token`, async (route) => {
		const sent = await authorization(page);
		const form = new URLSearchParams(route.request().postData() ?? '');
		const challenge = createHash('sha256')
			.update(form.get('code_verifier') ?? '')
			.digest('base64url');
		if (challenge !== sent.get('code_challenge') || form.get('code') !== 'one-time-code') {
			return route.fulfill({ status: 400, headers, json: { error: 'invalid_grant' } });
		}
		return route.fulfill({
			headers,
			json: {
				access_token: 'token-1',
				token_type: 'bearer',
				id_token: idToken(nonce ?? sent.get('nonce') ?? ''),
			},
		});
	});
}

async function signIn(page: Page, path = '/'): Promise<void> {
	await page.goto(path);
	await settleWebVitals(page);
	await page.getByRole('button', { name: 'Sign in with the provider' }).click();
}

test.describe('OIDC sign-in', () => {
	test('exchanges the code with PKCE and accepts the signed ID token', async ({ page }) => {
		await serveProvider(page);
		await signIn(page);
		await expect(page.getByTestId('sign-in')).toHaveText('signed in: token-1');
	});

	test('refuses an ID token made for another sign-in', async ({ page }) => {
		await serveProvider(page, 'another-nonce');
		await signIn(page);
		await expect(page.getByTestId('sign-in')).toHaveText('refused: Invalid ID token');
	});

	test('sends no code to a token endpoint without TLS', async ({ page }) => {
		const insecure = 'http://id.example';
		const origins: string[] = [];
		page.on('request', (request) => origins.push(new URL(request.url()).origin));
		await signIn(page, `/?provider=${insecure}`);
		await expect(page.getByTestId('sign-in')).toHaveText('refused: Token exchange request refused');
		expect(origins).not.toContain(insecure);
	});
});

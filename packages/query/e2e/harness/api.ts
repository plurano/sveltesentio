import { ProblemError, problemFromResponse } from '@sveltesentio/core';

const REQUEST_TIMEOUT_MS = 10_000;

export interface GreetingPayload {
	message: string;
}

export interface TopicItemsPayload {
	topic: string;
	items: string[];
}

export interface ResourcePayload {
	name: string;
}

export interface TodoListPayload {
	items: string[];
}

export interface ProfilePayload {
	id: string;
	name: string;
}

async function readBody(response: Response): Promise<unknown> {
	const text = await response.text();
	if (text.length === 0) return undefined;
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return text;
	}
}

export async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
	if (!path.startsWith('/')) {
		throw new ProblemError({
			type: 'urn:sveltesentio:query:invalid-origin',
			title: 'Same-origin path required',
			status: 400,
		});
	}
	const response = await fetch(path, {
		...init,
		headers: {
			accept: 'application/json, application/problem+json',
			...init.headers,
		},
		signal: init.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	});
	const body = await readBody(response);
	if (!response.ok) {
		throw problemFromResponse(response, body);
	}
	return body as T;
}

export function postJson<TResponse, TBody>(path: string, payload: TBody): Promise<TResponse> {
	return requestJson<TResponse>(path, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(payload),
	});
}

export function formatProblem(error: ProblemError): string {
	return `${error.type}: ${error.message}`;
}

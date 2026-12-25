# Test media

A generated test pattern and tone. `clip.webm` is VP9 and Opus, which every
Playwright browser decodes. The HLS rendition is H.264 and AAC: the Video.js HLS
engine reads AVC and HEVC video codecs only (`@videojs/html` 10.10.0). Recreate
the files from this directory with ffmpeg:

```bash
ffmpeg -f lavfi -i testsrc2=size=320x180:rate=10:duration=40 \
  -f lavfi -i sine=frequency=440:sample_rate=48000:duration=40 \
  -c:v libvpx-vp9 -b:v 0 -crf 55 -g 20 -pix_fmt yuv420p \
  -c:a libopus -b:a 24k -ac 1 -map_metadata -1 -fflags +bitexact clip.webm

ffmpeg -ss 1 -i clip.webm -frames:v 1 -q:v 5 poster.jpg

ffmpeg -i clip.webm -map 0:v -map 0:a \
  -c:v libx264 -profile:v baseline -preset veryslow -crf 40 -g 20 \
  -pix_fmt yuv420p -c:a aac -b:a 24k -map_metadata -1 \
  -fflags +bitexact -flags:v +bitexact -flags:a +bitexact \
  -f hls -hls_time 4 -hls_playlist_type vod -hls_segment_type fmp4 \
  -hls_flags single_file -master_pl_name index.m3u8 \
  -var_stream_map "v:0,agroup:a a:0,agroup:a,default:yes" "hls/s%v.m3u8"

ffmpeg -i clip.webm -map 0:v -map 0:a \
  -c:v libx264 -profile:v baseline -preset veryslow -crf 45 -g 40 \
  -pix_fmt yuv420p -c:a aac -b:a 24k -map_metadata -1 \
  -fflags +bitexact -flags:v +bitexact -flags:a +bitexact \
  -f hls -hls_time 10 -hls_playlist_type vod \
  -hls_segment_filename hls-ts/index.m2ts -hls_flags single_file \
  hls-ts/index.m3u8
```

`hls-ts/` has MPEG-TS segments, which only the hls.js adapter plays
(`hlsElement="hlsjs-video"`).

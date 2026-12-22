// Netlify Function: resolves a YouTube channel URL and reads its public RSS feed.
const headers = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*"
};
const response = (statusCode, payload) => ({ statusCode, headers, body: JSON.stringify(payload) });

function extractChannelId(html) {
  const patterns = [
    /"channelId":"(UC[\w-]{22})"/,
    /"externalId":"(UC[\w-]{22})"/,
    /\/channel\/(UC[\w-]{22})/
  ];
  for (const re of patterns) { const m = html.match(re); if (m) return m[1]; }
  return null;
}
function decodeHtml(s="") {
  return s.replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">");
}
function tag(xml, name) {
  const re = new RegExp(
    `<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`,
    "i"
  );
  const m = xml.match(re);
  return m ? decodeHtml(m[1].replace(/<[^>]+>/g, "").trim()) : "";
}

async function fetchVideoDuration(videoId) {
  // Try YouTube's public player metadata endpoint first. The RSS feed itself
  // does not contain duration, and watch-page HTML can be served as consent or
  // bot-check pages from serverless environments.
  try {
    const player = await fetch(`https://www.youtube.com/youtubei/v1/player? prettyPrint=false`.replace(' ', ''), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
        "x-youtube-client-name": "1",
        "x-youtube-client-version": "2.20241201.00.00"
      },
      body: JSON.stringify({
        videoId,
        context: { client: {
          clientName: "WEB",
          clientVersion: "2.20241201.00.00",
          hl: "ko",
          gl: "KR"
        } }
      })
    });
    if (player.ok) {
      const data = await player.json();
      const seconds = Number(data?.videoDetails?.lengthSeconds || 0);
      if (Number.isFinite(seconds) && seconds > 0) return seconds;
    }
  } catch (_) {}

  // Fallback for environments where the player metadata endpoint is unavailable.
  try {
    const page = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: {
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
        "accept-language": "ko-KR,ko;q=0.9,en;q=0.8"
      }
    });
    if (!page.ok) return 0;
    const html = await page.text();
    const patterns = [
      /"lengthSeconds"\s*:\s*"(\d+)"/,
      /"approxDurationMs"\s*:\s*"(\d+)"/
    ];
    for (let i = 0; i < patterns.length; i++) {
      const match = html.match(patterns[i]);
      if (match) return i === 0 ? Number(match[1]) : Math.round(Number(match[1]) / 1000);
    }
  } catch (_) {}
  return 0;
}
async function addDurations(videos) {
  // YouTube RSS does not include runtime, so retrieve it from each public watch page.
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, videos.length) }, async () => {
    while (cursor < videos.length) {
      const index = cursor++;
      videos[index].duration_sec = await fetchVideoDuration(videos[index].video_id);
    }
  });
  await Promise.all(workers);
  return videos;
}

function parseFeed(xml, channelId, channelName, category) {
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => m[1]);
  const videos = entries.map(entry => {
    const videoId = tag(entry, "yt:videoId");
    const title = tag(entry, "title");
    const published = tag(entry, "published");
    if (!videoId) return null;
    return { video_id: videoId, title, published_at: published, thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, duration_sec: 0, is_baseball: category === "스포츠", category, channel_id: channelId, channel_name: channelName };
  }).filter(Boolean);
  return videos;
}
exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers };
  if (event.httpMethod !== "POST") return response(405, { error: "POST 요청만 지원합니다." });
  try {
    const body = JSON.parse(event.body || "{}");
    if (body.action === "add") {
      const raw = String(body.url || "").trim();
      let parsed;
      try { parsed = new URL(raw); } catch { return response(400, { error: "올바른 YouTube 채널 주소를 입력해 주세요." }); }
      if (!/(^|\.)youtube\.com$/i.test(parsed.hostname) && parsed.hostname !== "youtu.be") return response(400, { error: "YouTube 채널 주소를 입력해 주세요." });
      let channelId = null;
      let channelName = "";
      const direct = raw.match(/\/channel\/(UC[\w-]{22})/);
      if (direct) channelId = direct[1];
      if (!channelId) {
        const page = await fetch(raw, { headers: { "user-agent": "Mozilla/5.0" } });
        if (!page.ok) return response(502, { error: "YouTube 채널 페이지를 가져오지 못했습니다." });
        const html = await page.text();
        channelId = extractChannelId(html);
        const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
        channelName = titleMatch ? decodeHtml(titleMatch[1].replace(/\s*-\s*YouTube\s*$/i,"").trim()) : "";
      }
      if (!channelId) return response(422, { error: "채널 ID를 찾지 못했습니다. 채널 홈 주소를 사용해 주세요." });
      const rss = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: { "user-agent": "Mozilla/5.0" } });
      if (!rss.ok) return response(502, { error: "채널의 공개 영상 피드를 가져오지 못했습니다." });
      const xml = await rss.text();
      if (!channelName) channelName = tag(xml, "title") || channelId;
      const category = String(body.category || "기타");
      const videos = await addDurations(parseFeed(xml, channelId, channelName, category));
      return response(200, { channel: { channel_id: channelId, name: channelName, category, source: "registered", videos } });
    }
    if (body.action === "duration") {
      const videoId = String(body.video_id || "");
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return response(400, { error: "유효하지 않은 영상 ID입니다." });
      const duration_sec = await fetchVideoDuration(videoId);
      return response(200, { video_id: videoId, duration_sec });
    }
    if (body.action === "feed") {
      const channelId = String(body.channel_id || "");
      if (!/^UC[\w-]{22}$/.test(channelId)) return response(400, { error: "유효하지 않은 채널 ID입니다." });
      const rss = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: { "user-agent": "Mozilla/5.0" } });
      if (!rss.ok) return response(502, { error: "채널 피드를 가져오지 못했습니다." });
      const xml = await rss.text();
      const name = tag(xml, "title") || channelId;
      const category = String(body.category || "기타");
      return response(200, { channel: { channel_id: channelId, name, category, source: "registered", videos: await addDurations(parseFeed(xml, channelId, name, category)) } });
    }
    return response(400, { error: "알 수 없는 작업입니다." });
  } catch (err) {
    return response(500, { error: "채널 정보를 가져오는 중 오류가 발생했습니다: " + err.message });
  }
};

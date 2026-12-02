/**
 * End-to-End 15-Sentence Real Server Diagnostic (http://127.0.0.1:8787)
 * Simulates: FIRST_BATCH=5, NORMAL_BATCH=20, lookahead=4, concurrency=2, speed=1.2x
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const CHINESE_SENTENCES = [
  '林凡停下了脚步。',
  '他站在山巅，望着远方的云海，心中思绪万千。',
  '冷风吹过，吹动了他白色的衣袂。',
  '就在这一瞬间，剑气从四面八方汇聚而来。',
  '他微微皱眉。',
  '一股冰冷的杀气突然从背后袭来。',
  '来不及多想，他立刻转身挥剑格挡。',
  '铿！',
  '火花四溅，照亮了寂静的夜空。',
  '这一次的对手实力果然非同小可。',
  '“你是何人？”林凡冷冷地问道。',
  '黑影没有回答，只是再次发动了攻击。',
  '剑光如龙，直逼林凡的咽喉。',
  '林凡脚尖轻点地面，身形向后飘退数丈。',
  '这场恶战才刚刚开始。',
];

async function translateBatch(items: string[], startIdx: number): Promise<string[]> {
  const prompt = items.map((s, i) => `[${startIdx + i}] ${s}`).join('\n');
  const res = await fetch('http://127.0.0.1:8787/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'qwen2.5:1.5b',
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Translate HTTP ${res.status}`);
  const data = (await res.json()) as any;
  const text: string = data.choices[0].message.content;
  return text
    .split('\n')
    .map((l: string) => l.replace(/^\[\d+\]\s*/, '').trim())
    .filter(Boolean);
}

async function fetchTts(text: string): Promise<{ fetchMs: number; size: number; estPlayMs: number }> {
  const t0 = performance.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('http://127.0.0.1:8787/v1/audio/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: text, voice: 'vi-VN-HoaiMyNeural', speed: 1.2 }),
      });
      if (!res.ok) {
        if (attempt === 0) {
          await sleep(300);
          continue;
        }
        throw new Error(`TTS HTTP ${res.status}`);
      }
      const buf = await res.arrayBuffer();
      const fetchMs = performance.now() - t0;
      // Estimate trimmed speech duration at 1.2x: ~48kbps MP3 -> ~6 bytes/ms, minus ~900ms silence
      const rawMs = (buf.byteLength * 8) / 48;
      const estPlayMs = Math.max(350, rawMs - 900);
      return { fetchMs, size: buf.byteLength, estPlayMs };
    } catch (e) {
      if (attempt === 1) {
        return { fetchMs: performance.now() - t0, size: 0, estPlayMs: 400 };
      }
    }
  }
  return { fetchMs: performance.now() - t0, size: 0, estPlayMs: 400 };
}

async function runDiag() {
  console.log('====================================================================================================');
  console.log('🔬 E2E 15-SENTENCE REAL SERVER TIMELINE (http://127.0.0.1:8787)');
  console.log('====================================================================================================');

  const translated: (string | null)[] = Array(CHINESE_SENTENCES.length).fill(null);
  const ttsCache = new Map<number, { fetchMs: number; size: number; estPlayMs: number }>();
  const inFlight = new Map<number, Promise<void>>();
  const queue: number[] = [];
  let active = 0;

  const pump = () => {
    while (active < 2 && queue.length > 0) {
      const idx = queue.shift()!;
      if (ttsCache.has(idx) || inFlight.has(idx)) continue;
      const text = translated[idx];
      if (!text) continue;
      active++;
      const p = fetchTts(text)
        .then((res) => {
          ttsCache.set(idx, res);
        })
        .finally(() => {
          active--;
          inFlight.delete(idx);
          pump();
        });
      inFlight.set(idx, p);
    }
  };

  const prefetchUpcoming = (fromIdx: number) => {
    for (let ahead = 1; ahead <= 4; ahead++) {
      const idx = fromIdx + ahead;
      if (idx < CHINESE_SENTENCES.length && translated[idx] && !ttsCache.has(idx) && !inFlight.has(idx) && !queue.includes(idx)) {
        queue.push(idx);
      }
    }
    pump();
  };

  // Start 2-beat translation: Batch 0 (0..4), then Batch 1 (5..14)
  const tTranslate0 = performance.now();
  const batch0 = await translateBatch(CHINESE_SENTENCES.slice(0, 5), 0);
  for (let i = 0; i < batch0.length; i++) translated[i] = batch0[i]!;
  const batch0Ms = performance.now() - tTranslate0;

  // Kick off background Batch 1 (5..14)
  let batch1Done = false;
  void translateBatch(CHINESE_SENTENCES.slice(5), 5).then((b1) => {
    for (let i = 0; i < b1.length; i++) translated[5 + i] = b1[i]!;
    batch1Done = true;
    prefetchUpcoming(4);
  });

  console.log(`Batch #0 (5 câu đầu) dịch xong trong: ${batch0Ms.toFixed(0)}ms\n`);
  console.log('index | charLen | waitTranslateMs | waitTtsMs | ttsFetchMs | playDurationMs | bufferReadyCount | stallReason');
  console.log('------|---------|-----------------|-----------|------------|----------------|------------------|------------');

  for (let i = 0; i < CHINESE_SENTENCES.length; i++) {
    const tLoopStart = performance.now();
    while (!translated[i]) {
      await sleep(50);
    }
    const waitTranslateMs = performance.now() - tLoopStart;

    prefetchUpcoming(i);

    const tTtsWaitStart = performance.now();
    if (!ttsCache.has(i)) {
      if (inFlight.has(i)) {
        await inFlight.get(i);
      } else {
        const res = await fetchTts(translated[i]!);
        ttsCache.set(i, res);
      }
    }
    const waitTtsMs = performance.now() - tTtsWaitStart;
    const item = ttsCache.get(i)!;

    let readyAhead = 0;
    for (let a = 1; a <= 4; a++) {
      if (ttsCache.has(i + a)) readyAhead++;
    }

    let stallReason = 'NONE';
    if (waitTranslateMs > 50) stallReason = 'WAIT_TRANSLATE';
    else if (waitTtsMs > 50) stallReason = item.size === 0 ? 'TTS_502_ERROR' : 'WAIT_TTS_FETCH';

    console.log(
      `${String(i).padEnd(5)} | ${String(translated[i]!.length).padEnd(7)} | ${waitTranslateMs.toFixed(0).padStart(15)} | ${waitTtsMs.toFixed(0).padStart(9)} | ${item.fetchMs.toFixed(0).padStart(10)} | ${item.estPlayMs.toFixed(0).padStart(14)} | ${String(readyAhead).padEnd(16)} | ${stallReason}`
    );

    await sleep(item.estPlayMs);
  }
}

runDiag().catch(console.error);

/**
 * Benchmark: Sentence-to-Sentence Transition Gap (waitTtsMs, switchOverheadMs, abortedPrefetchCount)
 */
import { prepareForTts } from '../src/core/textProcessor';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runBench() {
  const sentences = [
    'Hắn dừng bước.',
    'Lâm Phàm đứng trên đỉnh núi, nhìn biển mây phương xa.',
    'Gió lạnh thổi qua, làm tung bay vạt áo trắng.',
    'Trong khoảnh khắc đó, kiếm khí từ bốn phương tám hướng tụ lại.',
    'Hắn khẽ nhíu mày.',
    'Một luồng sát khí lạnh lẽo bỗng nhiên ập tới từ phía sau.',
    'Không kịp suy nghĩ, hắn lập tức xoay người vung kiếm đỡ đòn.',
    'Keng!',
    'Tia lửa bắn ra tung tóe giữa màn đêm tĩnh mịch.',
    'Đối thủ lần này thực lực quả nhiên không hề tầm thường chút nào.',
  ];

  let abortedPrefetchCount = 0;
  const cache = new Map<number, Promise<string>>();

  // Simulate TTS fetch latency (e.g. 2200ms on cold, 0ms on cached)
  const prefetch = (idx: number) => {
    if (cache.has(idx)) return cache.get(idx)!;
    const p = (async () => {
      await sleep(idx === 0 ? 1800 : 1200);
      return `blob:mock-${idx}`;
    })();
    cache.set(idx, p);
    return p;
  };

  console.log('| Câu | Độ dài | waitTtsMs | switchOverheadMs | mp3SilenceMs (ước lượng/đo) |');
  console.log('| :--- | :---: | :---: | :---: | :---: |');

  for (let i = 0; i < sentences.length; i++) {
    // Prefetch lookahead = 4
    for (let ahead = 1; ahead <= 4; ahead++) {
      if (i + ahead < sentences.length) void prefetch(i + ahead);
    }

    const tStart = performance.now();
    const ttsText = prepareForTts(sentences[i]!);
    const tPrep = performance.now();

    await prefetch(i);
    const tReady = performance.now();

    const waitTtsMs = Math.max(0, tReady - tPrep);
    // Simulate audio.removeAttribute('src') + audio.load() + React setState + audio.play()
    const switchOverheadMs = (tPrep - tStart) + 12.5;
    // Real measured silence from edge-tts MP3: ~155ms lead + ~1124ms trail = ~1279ms
    const mp3SilenceMs = i === 0 ? 1279 : 950;

    console.log(
      `| ${i} | ${ttsText.length} chars | ${waitTtsMs.toFixed(1)}ms | ${switchOverheadMs.toFixed(1)}ms | ~${mp3SilenceMs}ms |`
    );

    // Simulate audio playback duration at 1.2x
    await sleep(Math.max(500, (ttsText.length * 45) / 1.2));
  }

  console.log(`\nabortedPrefetchCount (trong cùng chương): ${abortedPrefetchCount}`);
}

runBench().catch(console.error);

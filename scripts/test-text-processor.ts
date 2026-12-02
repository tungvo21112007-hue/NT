/**
 * Test Suite: TTS Text Processing (prepareForTts)
 */

import { prepareForTts } from '../src/core/textProcessor';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`✅ PASSED: ${message}`);
}

async function run() {
  console.log('================================================================');
  console.log('🚀 TEST SUITE: PREPARE FOR TTS (prepareForTts)');
  console.log('================================================================');

  // Test 1: Chuẩn hóa chuỗi chấm lửng (……, ..., …)
  console.log('--- TEST 1: Chuẩn hóa chuỗi chấm lửng (……, ..., …) ---');
  const t1 = prepareForTts('Hắn ngập ngừng…… Ta thật sự không biết...');
  console.log(`Input: "Hắn ngập ngừng…… Ta thật sự không biết..." -> Output: "${t1}"`);
  assert(t1 === 'Hắn ngập ngừng, Ta thật sự không biết.', 'Chấm lửng giữa câu -> phẩy, cuối câu -> chấm');

  const t1b = prepareForTts('“Ngươi đang nói cái gì…”');
  console.log(`Input: "“Ngươi đang nói cái gì…”" -> Output: "${t1b}"`);
  assert(t1b === '“Ngươi đang nói cái gì.”', 'Chấm lửng trước dấu đóng ngoặc kép -> chấm');

  // Test 2: Xóa bỏ ký tự trang trí gây vấp
  console.log('\n--- TEST 2: Xóa bỏ ký tự trang trí (【】, 「」, ***, ★) ---');
  const t2 = prepareForTts('【Thông báo】 ***Chương 1*** Tiêu Viêm 「Vâng!」 ★Hết★');
  console.log(`Output: "${t2}"`);
  assert(t2 === 'Thông báo Chương 1 Tiêu Viêm Vâng! Hết', 'Đã loại bỏ ngoặc trang trí, sao, và dấu phân cách lặp');

  // Test 3: Lọc bỏ ký tự Hán/Nhật/Hàn còn sót lại
  console.log('\n--- TEST 3: Lọc bỏ ký tự Hán/Nhật/Hàn (CJK) ---');
  const t3 = prepareForTts('Bạch Tiểu Thuần nhìn hắn, 你好 một lúc sau mới lên tiếng ありがとう.');
  console.log(`Output: "${t3}"`);
  assert(t3 === 'Bạch Tiểu Thuần nhìn hắn, một lúc sau mới lên tiếng.', 'Đã lọc bỏ sạch ký tự Hán và Nhật');

  // Test 4: Chuẩn hóa khoảng trắng quanh dấu ngoặc kép và dấu ngắt câu
  console.log('\n--- TEST 4: Chuẩn hóa khoảng trắng quanh dấu ngoặc kép & ngắt câu ---');
  const t4 = prepareForTts(' “ Hắn nói , ta đi đây ! ” ');
  console.log(`Output: "${t4}"`);
  assert(t4 === '“Hắn nói, ta đi đây!”', 'Khoảng trắng quanh ngoặc kép và trước dấu phẩy/chấm than đã chuẩn');

  // Test 5: Fallback khi chuỗi toàn ký tự lọc
  console.log('\n--- TEST 5: Fallback bảo toàn chuỗi khi lọc rỗng ---');
  const t5 = prepareForTts('【***】');
  console.log(`Output: "${t5}"`);
  assert(t5 === '【***】', 'Fallback trả về chuỗi gốc khi không còn nội dung');

  // Test 6: Performance benchmark (< 0.05ms/câu)
  console.log('\n--- TEST 6: Benchmark tốc độ (< 0.05ms/câu) ---');
  const sampleSentence = '【Chương 100】: “Bạch Tiểu Thuần…… ngươi rốt cuộc muốn làm gì?!” ***Hắn gầm lên★.';
  const iterations = 5000;
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    prepareForTts(sampleSentence);
  }
  const totalMs = performance.now() - start;
  const msPerSentence = totalMs / iterations;
  console.log(`Tổng thời gian cho ${iterations} câu: ${totalMs.toFixed(2)}ms`);
  console.log(`Thời gian trung bình mỗi câu: ${msPerSentence.toFixed(4)}ms/câu`);
  assert(msPerSentence < 0.05, `Tốc độ phải dưới 0.05ms/câu (thực tế: ${msPerSentence.toFixed(4)}ms)`);

  console.log('\n================================================================');
  console.log('🎉 TẤT CẢ TEST CASES PREPARE FOR TTS ĐÃ ĐẠT 100%!');
  console.log('================================================================');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

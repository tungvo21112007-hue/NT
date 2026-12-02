# Quy tắc Kiểm thử Thực tế Trước Khi Báo cáo

- Trước khi báo cáo hoàn thành bất kỳ thay đổi nào (backend, extension, iOS, hoặc tối ưu tài nguyên), **bắt buộc phải chạy kiểm thử thực tế** và chỉ nêu số liệu đã đo được trực tiếp từ lần chạy sau cùng.
- Với **dịch thuật (`local-translator/server.py` / `translator.ts`)**: test thực tế cả đầu vào tiếng Trung (ra tiếng Việt tự nhiên) lẫn đầu vào tiếng Việt (giữ nguyên, không dịch bậy).
- Với **lồng tiếng (`Piper TTS`)**: gọi thực tế `/v1/audio/speech` kiểm tra HTTP 200, kích thước WAV, và đo `ps` RSS/CPU.
- Với **extension & iOS**: chạy `npx tsc --noEmit`, `npm run build:safari` (hoặc `npm run deploy:ios`), và nêu rõ phạm vi nào đã chạy thật trên thiết bị/Simulator, phạm vi nào chưa test được.

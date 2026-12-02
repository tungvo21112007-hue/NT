# Cài NovelVoice trên iPhone

Safari cần Xcode để đóng gói extension thành app iOS. Cài Xcode đầy đủ, mở Xcode một lần, rồi chọn Xcode trong **Xcode > Settings > Locations**. Sau đó chạy:

```sh
npm run package:safari:ios
```

Mở file `.xcodeproj` được tạo trong `ios/NovelVoiceSafari`, chọn iPhone và Signing Team, rồi bấm **Run**. Trên iPhone, bật NovelVoice trong **Cài đặt > Safari > Extensions**. Safari sẽ xin quyền truy cập mạng cục bộ khi kết nối dịch vụ trên Mac.

## Kết nối dịch vụ dịch và TTS trên Mac

Cho iPhone và Mac vào cùng Wi-Fi. Lấy địa chỉ IPv4 của Mac bằng `ipconfig getifaddr en0`, rồi khởi động server với địa chỉ đó:

```sh
NOVELVOICE_BIND_HOST=192.168.1.20 ./local-translator/start.sh
```

Thay địa chỉ ví dụ bằng IP thật của Mac. Trong NovelVoice trên iPhone, chọn provider **Local QT**, đặt **Base URL** thành `http://192.168.1.20:8787/v1`, và **Cloud TTS URL** thành `http://192.168.1.20:8787`. Nếu cài server chạy nền bằng `install-service.sh`, chạy script đó với cùng biến `NOVELVOICE_BIND_HOST`.

Giữ Mac bật và cùng mạng Wi-Fi trong khi dùng dịch/TTS. Giá sách và tiến độ iPhone lưu riêng; dữ liệu Chrome không tự đồng bộ.

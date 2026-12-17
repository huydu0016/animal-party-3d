HƯỚNG DẪN NẠP MODEL 3D THÚ BÔNG (.GLB / .GLTF) CHO ANIMAL PARTY
================================================================

Bạn có thể thay thế ngoại hình của bất kỳ thú bông nào (corgi, cat, duck, panda, bunny, croc) bằng file 3D định dạng .glb hoặc .gltf theo 2 cách:

Cách 1: Nạp trực tiếp ngay trong game (khuyên dùng)
- Tại màn hình chính, chọn thú bông muốn thay đổi.
- Nhấn nút "📦 Nạp file .glb" để chọn file .glb / .gltf từ máy của bạn.
- Model sẽ tự động được căn giữa, chuẩn hóa kích thước và thay thế thú bông trên bàn xoay cũng như trong trận đấu!
- Nhấn "↺ Mặc định" bất kỳ lúc nào để quay lại thú bông nhồi bông mặc định.

Cách 2: Cài sẵn vào thư mục dự án
1. Chép file model vào thư mục này (ví dụ: public/models/corgi.glb, public/models/cat.glb).
2. Mở file manifest.json cùng thư mục và khai báo đường dẫn:
   {
     "models": {
       "corgi": "/models/corgi.glb",
       "cat": "/models/cat.glb"
     }
   }
3. Khởi động lại hoặc tải lại trang web — game sẽ tự động tải sẵn các model đã khai báo.

Lưu ý:
- Hỗ trợ chuẩn glTF 2.0 (.glb nhúng sẵn texture/material là gọn nhất).
- Nếu file có sẵn animation clip (ví dụ Idle / Walk / Run), game sẽ tự động phát animation đó.

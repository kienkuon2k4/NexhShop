# BÁO CÁO BÀI TẬP LỚN
### HỌC PHẦN: PHÁT TRIỂN HỆ THỐNG THÔNG TIN QUẢN LÝ
---
# ĐỀ TÀI: HỆ THỐNG THÔNG TIN QUẢN LÝ ĐƠN HÀNG VÀ TỒN KHO NEXTSHOP
*(Mô hình Sàn Thương Mại Điện Tử Đa Gian Hàng - Xử Lý Đơn Hàng Bất Đồng Bộ & Tích Hợp AI Kiểm Duyệt)*

* **Cơ sở đào tạo**: Học viện Công nghệ Bưu chính Viễn thông (PTIT)
* **Khoa**: Công nghệ Thông tin / Hệ thống Thông tin
* **Giảng viên hướng dẫn**: [Điền tên Giảng viên]
* **Sinh viên thực hiện**: [Họ và tên Sinh viên]
* **Mã sinh viên (MSSV)**: [Mã sinh viên]
* **Lớp / Nhóm thực hiện**: [Lớp và nhóm bài tập lớn]
* **Năm học / Học kỳ**: Năm học 2025 - 2026

---

## MỤC LỤC
1. [DANH MỤC TỪ VIẾT TẮT](#danh-mục-từ-viết-tắt)
2. [DANH MỤC BẢNG BIỂU VÀ HÌNH VẼ](#danh-mục-bảng-biểu-và-hình-vẽ)
3. [LỜI MỞ ĐẦU](#lời-mở-đầu)
   * 1. Bối cảnh và lý do chọn đề tài
   * 2. Mục tiêu nghiên cứu và phát triển
   * 3. Đối tượng và phạm vi nghiên cứu
   * 4. Phương pháp tiếp cận và cấu trúc báo cáo
4. [CHƯƠNG 1: TỔNG QUAN VÀ KHẢO SÁT HIỆN TRẠNG HỆ THỐNG](#chương-1-tổng-quan-và-khảo-sát-hiện-trạng-hệ-thống)
   * 1.1 Khảo sát hiện trạng và nhu cầu thông tin
   * 1.2 Phân tích các tác nhân tham gia hệ thống
   * 1.3 Phân rã yêu cầu chức năng (Functional Requirements)
   * 1.4 Yêu cầu phi chức năng (Non-functional Requirements)
5. [CHƯƠNG 2: PHÂN TÍCH VÀ ĐẶC TẢ NGHIỆP VỤ NGƯỜI MUA (BUYER)](#chương-2-phân-tích-và-đặc-tả-nghiệp-vụ-người-mua-buyer)
   * 2.1 Quản lý tài khoản và khám phá danh mục hàng hóa
   * 2.2 Quản lý giỏ hàng và quy trình đặt hàng (Checkout)
   * 2.3 Theo dõi trạng thái đơn hàng và phản hồi đánh giá (Reviews)
   * 2.4 Nghiệp vụ xử lý sau bán hàng: Đổi trả và hoàn tiền (Returns & Refunds)
6. [CHƯƠNG 3: PHÂN TÍCH VÀ ĐẶC TẢ NGHIỆP VỤ NGƯỜI BÁN VÀ QUẢN TRỊ](#chương-3-phân-tích-và-đặc-tả-nghiệp-vụ-người-bán-và-quản-trị)
   * 3.1 Quy trình đăng ký và xét duyệt gian hàng (Shop Onboarding & KYC)
   * 3.2 Quản trị danh mục và phiên bản sản phẩm (Product Versioning & SKU Management)
   * 3.3 Quản lý đơn hàng và các chiến dịch xúc tiến bán lẻ (Sale Campaigns & Marketing)
   * 3.4 Nghiệp vụ quản trị viên sàn (Admin Operations Portal)
   * 3.5 Hệ thống hỗ trợ khách hàng và người bán (Customer Support & Chat)
   * 3.6 Ma trận phân quyền truy cập (RBAC - Role-Based Access Control)
7. [CHƯƠNG 4: CƠ CHẾ XỬ LÝ ĐƠN HÀNG CẠNH TRANH VÀ KIỂM SOÁT TỒN KHO](#chương-4-cơ-chế-xử-lý-đơn-hàng-cạnh-tranh-và-kiểm-soát-tồn-kho)
   * 4.1 Vòng đời đơn hàng và ma trận tác động số lượng tồn kho
   * 4.2 Bài toán tranh chấp tài nguyên sản phẩm cuối cùng (The Last Unit Race Condition)
   * 4.3 Kiến trúc hàng đợi thông điệp RabbitMQ và xử lý đơn bất đồng bộ
   * 4.4 Kiểm soát giao dịch SQLite `BEGIN IMMEDIATE` và tính Idempotent (Chống lặp)
   * 4.5 Quy trình hủy đơn và tái nhập kho (Restocking & Rollback Flow)
8. [CHƯƠNG 5: THIẾT KẾ HỆ THỐNG VÀ CƠ SỞ DỮ LIỆU](#chương-5-thiết-kế-hệ-thống-và-cơ-sở-dữ-liệu)
   * 5.1 Kiến trúc tổng thể hệ thống (System Architecture)
   * 5.2 Sơ đồ luồng dữ liệu (Data Flow Diagrams - DFD)
   * 5.3 Mô hình quan hệ thực thể (Entity-Relationship Diagram - ERD)
   * 5.4 Từ điển dữ liệu chi tiết (Data Dictionary - 15 Bảng)
   * 5.5 Chiến lược phân chia lưu trữ và lộ trình di chuyển dữ liệu (Data Migration)
9. [CHƯƠNG 6: TÍCH HỢP TRÍ TUỆ NHÂN TẠO VÀ HỖ TRỢ RA QUYẾT ĐỊNH (DSS)](#chương-6-tích-hợp-trí-tuệ-nhân-tạo-và-hỗ-trợ-ra-quyết-định-dss)
   * 6.1 Mô hình kiểm duyệt nội dung đa phương thức (OpenAI Omnimoderation)
   * 6.2 Quy trình kiểm duyệt kết hợp Người - Máy (Human-in-the-Loop Moderation)
   * 6.3 Mô hình hỗ trợ quyết định: Dự báo nhu cầu bổ sung hàng hóa (Safety Stock & Lead Time)
   * 6.4 Phân tích báo cáo quản trị: Tỷ lệ hoàn/hủy và doanh thu gian hàng
10. [CHƯƠNG 7: CÀI ĐẶT, TRIỂN KHAI VÀ HƯỚNG DẪN VẬN HÀNH](#chương-7-cài-đặt-triển-khai-và-hướng-dẫn-vận-hành)
    * 7.1 Cấu trúc mã nguồn dự án
    * 7.2 Cấu hình môi trường và các tham số vận hành
    * 7.3 Hướng dẫn khởi chạy hệ thống (Next.js App & Order Worker)
    * 7.4 Kịch bản trình diễn (Demo Scenarios) theo 3 vai trò
    * 7.5 Biện pháp sao lưu và đảm bảo an toàn dữ liệu SQLite WAL
11. [CHƯƠNG 8: KIỂM THỬ VÀ ĐÁNH GIÁ HỆ THỐNG](#chương-8-kiểm-thử-và-đánh-giá-hệ-thống)
    * 8.1 Chiến lược kiểm thử phần mềm
    * 8.2 Kết quả kiểm thử tự động (Unit Test & Concurrency Race Condition)
    * 8.3 Kịch bản kiểm thử tích hợp toàn diện
    * 8.4 Ma trận truy vết yêu cầu phần mềm (Requirements Traceability Matrix - RTM)
    * 8.5 Đánh giá ưu điểm, hạn chế và định hướng phát triển
12. [KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN](#kết-luận-và-hướng-phát-triển)
13. [TÀI LIỆU THAM KHẢO](#tài-liệu-tham-khảo)

---

## DANH MỤC TỪ VIẾT TẮT

| Viết tắt | Thuật ngữ tiếng Anh | Ý nghĩa / Giải thích tiếng Việt |
| :--- | :--- | :--- |
| **HTTTQL / MIS** | Management Information Systems | Hệ thống thông tin quản lý |
| **TMĐT / E-Com** | Electronic Commerce | Thương mại điện tử |
| **SKU** | Stock Keeping Unit | Đơn vị phân loại hàng hóa tồn kho (mã biến thể) |
| **RBAC** | Role-Based Access Control | Kiểm soát truy cập dựa trên vai trò |
| **ACID** | Atomicity, Consistency, Isolation, Durability | Các đặc tính đảm bảo an toàn giao dịch cơ sở dữ liệu |
| **MQ / AMQP** | Advanced Message Queuing Protocol | Giao thức truyền hàng đợi thông điệp nâng cao (RabbitMQ) |
| **DSS** | Decision Support System | Hệ thống hỗ trợ ra quyết định |
| **AI** | Artificial Intelligence | Trí tuệ nhân tạo |
| **KYC** | Know Your Customer | Quy trình xác minh danh tính và năng lực đối tác / gian hàng |
| **RTM** | Requirements Traceability Matrix | Ma trận truy vết yêu cầu phần mềm |
| **DFD** | Data Flow Diagram | Sơ đồ luồng dữ liệu |
| **ERD** | Entity Relationship Diagram | Sơ đồ quan hệ thực thể |
| **WAL** | Write-Ahead Logging | Cơ chế ghi nhật ký trước khi ghi đĩa trong CSDL SQLite |
| **COD** | Cash On Delivery | Phương thức thanh toán tiền mặt khi nhận hàng |

---

## DANH MỤC BẢNG BIỂU VÀ HÌNH VẼ

* **Bảng 1.1**: Bảng phân tích tác nhân và các quyết định nghiệp vụ.
* **Bảng 1.2**: Phân rã danh mục yêu cầu chức năng hệ thống (F01 – F12).
* **Bảng 1.3**: Yêu cầu phi chức năng và tiêu chuẩn kỹ thuật.
* **Bảng 2.1**: Luồng các bước mua hàng và các nhánh xử lý ngoại lệ.
* **Bảng 2.2**: Quy tắc kiểm soát và xuất bản đánh giá sản phẩm.
* **Bảng 3.1**: Ma trận trạng thái và quyết định kiểm duyệt nội dung sản phẩm.
* **Bảng 3.2**: Phân công chức năng trên cổng thông tin Quản trị viên (Admin Portal).
* **Bảng 3.3**: Ma trận phân quyền truy cập RBAC theo vai trò người dùng.
* **Bảng 4.1**: Ma trận trạng thái đơn hàng và tác động số lượng tồn kho.
* **Bảng 5.1**: Nguồn dữ liệu và phạm vi lưu trữ của từng phân hệ.
* **Bảng 5.2**: Từ điển dữ liệu chi tiết cho 15 bảng trong CSDL SQLite.
* **Bảng 6.1**: Ma trận nhãn phân loại vi phạm của OpenAI Moderation API.
* **Bảng 6.2**: Mô hình tính toán gợi ý lượng hàng cần nhập trước chiến dịch Sale.
* **Bảng 7.1**: Cấu trúc các thư mục mã nguồn và trách nhiệm thành phần.
* **Bảng 7.2**: Kịch bản các bước chạy Demo hoàn chỉnh 3 vai trò.
* **Bảng 8.1**: Báo cáo kết quả kiểm thử đơn vị tự động (Concurrency Tests).
* **Bảng PL.1**: Ma trận truy vết yêu cầu phần mềm (RTM).
* **Hình 4.1**: Sơ đồ tuần tự xử lý đơn hàng bất đồng bộ với RabbitMQ.
* **Hình 5.1**: Sơ đồ kiến trúc tổng thể hệ thống NextShop.
* **Hình 5.2**: Sơ đồ quan hệ thực thể (ERD) hoàn chỉnh.
* **Hình 6.1**: Lưu đồ thuật toán kiểm duyệt nội dung Human-in-the-loop.

---

## LỜI MỞ ĐẦU

### 1. Bối cảnh và lý do chọn đề tài
Trong kỷ nguyên kinh tế số, các sàn thương mại điện tử (TMĐT) đã trở thành hạ tầng thương mại không thể thiếu. Một sàn TMĐT thành công không chỉ đơn thuần là nơi trưng bày sản phẩm để khách hàng đặt mua, mà bản chất là một **Hệ thống Thông tin Quản lý (HTTTQL - MIS)** phức tạp, nơi hội tụ của luồng hàng hóa (Physical Goods Flow), luồng thông tin (Information Flow) và luồng tài chính (Financial Flow).

Qua quá trình khảo sát thực tế, các doanh nghiệp vận hành sàn TMĐT thường đối mặt với ba bài toán kỹ thuật và nghiệp vụ then chốt:
1. **Bài toán tranh chấp tài nguyên (Concurrency & Race Conditions)**: Khi diễn ra các sự kiện mua sắm lớn (Flash Sale, Black Friday), hàng nghìn người dùng đồng thời bấm nút mua một sản phẩm chỉ còn duy nhất 1 đơn vị tồn kho (*The Last Unit Problem*). Nếu không có cơ chế khóa giao dịch và hàng đợi kiểm soát, hệ thống sẽ rơi vào tình trạng bán vượt quá tồn kho thực tế (*Overselling*), dẫn đến trải nghiệm khách hàng tồi tệ, chi phí đền bù và hủy đơn tăng cao.
2. **Bài toán kiểm soát chất lượng nội dung và an toàn thông tin**: Với mô hình sàn đa người bán (Marketplace), hàng nghìn sản phẩm và đánh giá được người bán/người mua tạo mới mỗi ngày. Sàn đối mặt với nguy cơ xuất hiện hàng cấm, nội dung bạo lực, khiêu dâm, quấy rối hoặc gian lận thương mại. Việc kiểm duyệt hoàn toàn thủ công gây quá tải và chậm trễ, nhưng nếu phụ thuộc 100% vào tự động hóa thì rủi ro sai sót (False Positives/Negatives) rất lớn. Do đó, một mô hình phối hợp giữa Trí tuệ nhân tạo (AI) và Con người (*Human-in-the-loop*) là giải pháp tất yếu.
3. **Bài toán hỗ trợ ra quyết định tồn kho (Inventory Decision Support)**: Tồn kho dư thừa gây đọng vốn, trong khi đứt hàng gây mất doanh thu. Hệ thống cần tự động tính toán điểm đặt hàng lại (*Reorder Point*), tồn kho an toàn (*Safety Stock*) và đưa ra gợi ý nhập hàng dựa trên thời gian giao hàng của nhà cung cấp (*Lead Time*) và nhu cầu tăng vọt trong các đợt khuyến mãi.

Nhận thức rõ tầm quan trọng của các bài toán trên, nhóm nghiên cứu đã lựa chọn và xây dựng đề tài: **"Hệ thống Thông tin Quản lý Đơn hàng và Tồn kho NextShop"** cho Bài tập lớn học phần *Phát triển Hệ thống Thông tin Quản lý*.

### 2. Mục tiêu nghiên cứu và phát triển
* **Về mặt nghiệp vụ**:
  * Chuẩn hóa và tự động hóa toàn diện chu trình bán hàng đa tác nhân: từ đăng ký/xét duyệt gian hàng, đăng tải và kiểm duyệt sản phẩm đa biến thể, giỏ hàng, đặt hàng, xử lý đóng gói, giao nhận, đến đánh giá và xử lý đổi trả.
  * Cung cấp các công cụ hỗ trợ người quản lý (Shop Owner & Admin) đưa ra quyết định nhập hàng, quản lý dòng tiền và kiểm soát rủi ro hoàn hủy.
* **Về mặt kỹ thuật**:
  * Xây dựng kiến trúc hiện đại dựa trên **Next.js 16 (App Router)** và **React 19**, mang lại hiệu năng cao và chuẩn SEO.
  * Thiết kế cơ sở dữ liệu quan hệ chặt chẽ với **SQLite**, tuân thủ nghiêm ngặt các ràng buộc toàn vẹn khóa ngoại, kiểm tra miền giá trị (`CHECK constraint`) và chỉ mục tối ưu.
  * Ứng dụng cơ chế kiểm soát tranh chấp bằng khóa tức thời SQLite (`BEGIN IMMEDIATE`) kết hợp hàng đợi phân tán **RabbitMQ** với cơ chế xác nhận đơn (*Single Active Consumer / Message Ack*) để giải quyết triệt để lỗi bán vượt tồn kho.
  * Tích hợp dịch vụ trí tuệ nhân tạo **OpenAI Omnimoderation** xử lý đa phương thức (Multimodal - Text & Images), xây dựng luồng phê duyệt kép bảo đảm an toàn thông tin sàn.

### 3. Đối tượng và phạm vi nghiên cứu
* **Đối tượng nghiên cứu**: Quy trình nghiệp vụ quản lý sàn TMĐT; mô hình dữ liệu quan hệ cho đơn hàng, kho bãi và sản phẩm; cơ chế xử lý hàng đợi và tranh chấp concurrency; ứng dụng AI trong quản trị nội dung.
* **Phạm vi hệ thống**:
  * Mô hình sàn B2C/C2C tập trung vào 3 tác nhân chính: Khách mua hàng (*Buyer*), Người bán hàng (*Seller*), và Quản trị viên sàn (*Admin*).
  * Trọng tâm kỹ thuật được kiểm chứng sâu: Quản lý phiên bản sản phẩm (`product_versions`), cơ chế khóa tồn kho (`inventory.reserved`), hàng đợi xử lý đơn hàng (`order_worker`), và phân hệ kiểm duyệt AI (`moderation_cases`).
  * Phạm vi giới hạn ở phiên bản nguyên mẫu: Hệ thống giả lập các cổng thanh toán thực tế (hiện hỗ trợ COD và kiểm tra luồng thanh toán nội bộ) và tích hợp các hãng vận chuyển qua trạng thái logic.

### 4. Phương pháp tiếp cận và cấu trúc báo cáo
Đề tài áp dụng phương pháp phân tích thiết kế hệ thống có cấu trúc kết hợp hướng đối tượng, tiếp cận từ khảo sát yêu cầu thực tế, xây dựng ma trận tác nhân, thiết kế kiến trúc, mô hình hóa dữ liệu (DFD, ERD), lập trình cài đặt nguyên mẫu và kiểm thử tự động với Node Test Runner.

Báo cáo được bố cục thành 8 chương chuyên sâu cùng phần mở đầu, kết luận và phụ lục ma trận truy vết yêu cầu.

---

## CHƯƠNG 1: TỔNG QUAN VÀ KHẢO SÁT HIỆN TRẠNG HỆ THỐNG

### 1.1 Khảo sát hiện trạng và nhu cầu thông tin
Hệ thống sàn NextShop được cấu trúc thành ba phân hệ giao diện tương ứng với ba không gian làm việc chuyên biệt:
1. **Cổng Khách hàng (Buyer Storefront)**: Môi trường trải nghiệm mua sắm hiện đại, cho phép tìm kiếm nhanh, lọc theo phân loại ngành hàng, xem chi tiết thuộc tính sản phẩm, quản lý giỏ hàng, đặt hàng và theo dõi đơn mua.
2. **Kênh Người bán (Seller Portal)**: Bảng điều khiển quản lý gian hàng bao gồm quản lý hồ sơ shop, quản lý danh mục sản phẩm theo phiên bản, tạo chiến dịch khuyến mãi (Flash Sale / Voucher), theo dõi đơn đặt hàng và quản lý tồn kho.
3. **Cổng Quản trị sàn (Admin Control Panel)**: Trung tâm điều hành kiểm soát hồ sơ xin mở shop của đối tác, xét duyệt nội dung bị AI gắn cờ (sản phẩm vi phạm, đánh giá xấu), giám sát chỉ số sàn và hỗ trợ trực tuyến khách hàng.

### 1.2 Phân tích các tác nhân tham gia hệ thống

#### Bảng 1.1: Bảng phân tích tác nhân và các quyết định nghiệp vụ
| Tác nhân (Actor) | Trách nhiệm và Quyền hạn | Dữ liệu đầu vào chính | Quyết định & Kết quả nghiệp vụ |
| :--- | :--- | :--- | :--- |
| **Khách mua (Buyer)** | Tìm kiếm, xem hàng, mua sắm và gửi phản hồi chất lượng. | Từ khóa, bộ lọc, thông tin giao hàng, số lượng mua, nội dung đánh giá sao. | Quyết định thêm giỏ, tạo đơn hàng thanh toán COD, yêu cầu hủy/trả hàng, gửi đánh giá. |
| **Người bán (Seller)** | Quản lý danh mục, kiểm soát tồn kho và hoàn tất giao dịch. | Hồ sơ shop, thông tin sản phẩm/biến thể, giá bán, số lượng nhập kho, kế hoạch sale. | Đăng/sửa sản phẩm, duyệt đóng gói, giao vận chuyển, chấp thuận hoàn hàng, lập kế hoạch nhập kho. |
| **Quản trị viên (Admin)** | Giám sát toàn sàn, bảo đảm an toàn thông tin và chất lượng đối tác. | Hồ sơ pháp lý shop, danh sách vi phạm do AI gắn cờ, khiếu nại khách hàng. | Duyệt/từ chối mở shop, duyệt/từ chối nội dung sản phẩm/đánh giá, hỗ trợ giải quyết sự cố. |
| **Hệ thống AI (OpenAI API)** | Phân tích tự động nội dung văn bản và hình ảnh theo chính sách an toàn. | Chuỗi văn bản tiêu đề/mô tả/review, danh sách liên kết ảnh hoặc Base64. | Trả về cờ `flagged: true/false` và danh sách danh mục vi phạm (`hate`, `violence`, `sexual`...). |

### 1.3 Phân rã yêu cầu chức năng (Functional Requirements)

#### Bảng 1.2: Bảng phân rã yêu cầu chức năng (F01 – F12)
| Mã yêu cầu | Tên phân hệ | Mô tả chi tiết đầu ra nghiệp vụ |
| :--- | :--- | :--- |
| **F01** | Xác thực & Hồ sơ | Đăng nhập chuyển đổi vai trò nhanh (Demo Mode), quản lý thông tin tài khoản, danh bạ địa chỉ giao hàng (`shipping_addresses`) có cờ mặc định duy nhất. |
| **F02** | Khám phá sản phẩm | Tìm kiếm tức thời theo từ khóa, lọc danh mục, hiển thị huy hiệu (Best Seller, Flash Sale), chi tiết biến thể và tình trạng kho. |
| **F03** | Giỏ hàng & Đặt hàng | Thêm/bớt số lượng, chọn biến thể SKU, áp dụng mã giảm giá, kiểm tra tính khả dụng của tồn kho trước khi gửi yêu cầu. |
| **F04** | Theo dõi đơn & Trả hàng | Tra cứu tiến độ đơn hàng (Chờ duyệt, Đang đóng gói, Đang giao, Đã giao, Đã hủy), tạo yêu cầu đổi trả cho từng dòng hàng (`order_returns`). |
| **F05** | Đánh giá sản phẩm | Cho phép người mua đánh giá 1-5 sao và để lại nhận xét cho từng sản phẩm đã mua; tự động gửi qua bộ lọc AI kiểm duyệt trước khi công khai. |
| **F06** | Đăng ký gian hàng | Thu thập thông tin định danh (Tên shop, SĐT, MST/CCCD, Địa chỉ lấy hàng), đưa hồ sơ vào trạng thái chờ duyệt KYC (`shop_applications`). |
| **F07** | Phê duyệt gian hàng | Quản trị viên tra cứu hồ sơ KYC, chấp thuận hoặc từ chối có kèm lý do; khi chấp thuận tự động tạo thực thể `shops` và nâng quyền user lên `SELLER`. |
| **F08** | Quản lý phiên bản hàng | Hỗ trợ lưu lịch sử sửa đổi sản phẩm (`product_versions`). Bản sửa đổi chờ duyệt không làm gián đoạn bản đang bán công khai trên sàn. |
| **F09** | Quản lý kho & Nhập hàng | Quản lý tồn kho thực tế (`on_hand`), tồn kho giữ chỗ (`reserved`), lập phiếu nhập kho dự kiến (`stock_receipts`) để bổ sung hàng hóa. |
| **F10** | Xúc tiến thương mại | Thiết lập chiến dịch khuyến mãi (`sale_campaigns`), gán hệ số nhu cầu dự kiến (`expected_demand_multiplier`) theo từng SKU. |
| **F11** | Kiểm duyệt nội dung AI | Tự động quét vi phạm nội dung bằng API AI; chuyển các trường hợp nghi vấn vào danh sách chờ quản trị viên xử lý (`moderation_cases`). |
| **F12** | Hỗ trợ ra quyết định | Tính toán điểm an toàn tồn kho, phát hiện nguy cơ cháy hàng trước ngày sale, thống kê tỷ lệ hoàn/hủy và doanh thu gian hàng. |

### 1.4 Yêu cầu phi chức năng (Non-functional Requirements)
* **Tính nhất quán dữ liệu (ACID Compliance)**: Mọi thao tác biến động số lượng tồn kho và tạo đơn hàng phải được bọc trong giao dịch có mức cô lập cao (`BEGIN IMMEDIATE` trong SQLite) để đảm bảo không xảy ra hiện tượng *Lost Updates* hay *Phantom Reads*.
* **Xử lý tranh chấp và độ trễ thấp (High Concurrency & Low Latency)**: Hệ thống sử dụng hàng đợi Message Queue RabbitMQ để đệm các yêu cầu đặt hàng, đảm bảo thời gian phản hồi API nhận đơn dưới 100ms ngay cả khi lưu lượng tăng đột biến.
* **Tính bền bỉ và chịu lỗi (Fault Tolerance & Idempotency)**: Đơn hàng bị gửi lặp lại (do mạng chập chờn hoặc retry từ client) không được tạo trùng đơn hay trừ kho hai lần nhờ cơ chế khóa bản ghi duy nhất.
* **Bảo mật và an toàn dữ liệu**: Phân quyền nghiêm ngặt theo mô hình RBAC; kiểm tra xác thực quyền sở hữu (chủ gian hàng chỉ được sửa sản phẩm và xử lý đơn thuộc shop của mình); kiểm soát kích thước tải lên (tối đa 16MB) để ngăn chặn tấn công từ chối dịch vụ (DoS).

---

## CHƯƠNG 2: PHÂN TÍCH VÀ ĐẶC TẢ NGHIỆP VỤ NGƯỜI MUA (BUYER)

```mermaid
flowchart TD
    Start([Khách xem sản phẩm]) --> AddCart[Thêm mặt hàng & chọn SKU vào giỏ]
    AddCart --> ViewCart[Xem giỏ hàng & áp voucher]
    ViewCart --> Checkout[Bấm Đặt hàng / Chọn địa chỉ nhận]
    Checkout --> EnqueueOrder[Hệ thống ghi nhận đơn vào CSDL - QUEUED]
    EnqueueOrder --> WorkerProcess{Worker kiểm tra tồn khả dụng}
    WorkerProcess -- Đủ hàng --> ReserveStock[Giữ chỗ tồn kho: reserved += sl]
    ReserveStock --> SetPending[Đơn chuyển trạng thái PENDING]
    WorkerProcess -- Thiếu hàng --> SetOOS[Đơn chuyển trạng thái OUT_OF_STOCK]
    SetPending --> Tracking[Khách theo dõi: Đóng gói -> Đang giao -> Đã giao]
    Tracking --> ReviewOrReturn{Sau khi nhận hàng}
    ReviewOrReturn -- Hài lòng --> SubmitReview[Gửi đánh giá sao & nhận xét]
    ReviewOrReturn -- Lỗi/Hỏng --> SubmitReturn[Tạo yêu cầu hoàn hàng order_returns]
    SubmitReview --> AIModeration[Kiểm duyệt AI tự động]
```

### 2.1 Quản lý tài khoản và khám phá danh mục hàng hóa
Khách hàng truy cập sàn có thể xem danh mục hàng hóa theo cây phân loại (Điện tử, Thời trang, Nhà cửa đời sống...), sử dụng thanh tìm kiếm tức thời và xem chi tiết sản phẩm. Trang chi tiết (Product Detail Page - PDP) cung cấp đầy đủ thông tin:
* Thư viện ảnh sản phẩm độ phân giải cao có thể phóng to.
* Lựa chọn các biến thể mẫu mã (SKU), cập nhật giá tiền tương ứng theo thời gian thực.
* Hiển thị trạng thái kho (Còn hàng / Tạm hết hàng) giúp khách hàng nắm rõ trước khi ra quyết định.
* Khách hàng có thể lưu trữ nhiều địa chỉ giao hàng (`shipping_addresses`), phân loại theo nhãn (Nhà riêng, Văn phòng), trong đó chỉ có duy nhất một địa chỉ được đánh dấu mặc định (`is_default = 1`).

### 2.2 Quản lý giỏ hàng và quy trình đặt hàng (Checkout)
* **Quản lý giỏ hàng**: Khách hàng có thể điều chỉnh số lượng mua, chọn lại thuộc tính biến thể hoặc xóa sản phẩm khỏi giỏ.
* **Quy trình Checkout**: Khi bấm tiến hành đặt hàng, hệ thống thực hiện kiểm tra sơ bộ tồn kho khả dụng (`on_hand - reserved >= quantity`). Khách hàng chọn phương thức thanh toán (COD hoặc chuyển khoản) và xác nhận đặt mua.
* **Ghi nhận yêu cầu**: Thay vì xử lý trực tiếp gây nghẽn kết nối, hệ thống ghi nhận một bản ghi yêu cầu đặt hàng (`order_requests`) với trạng thái ban đầu là `QUEUED` và chuyển tiếp mã đơn vào hàng đợi RabbitMQ.

#### Bảng 2.1: Ma trận luồng mua hàng và các nhánh xử lý
| Bước | Thao tác người mua | Xử lý của hệ thống | Nhánh xử lý ngoại lệ |
| :--- | :--- | :--- | :--- |
| **1. Chọn mua** | Nhấn "Thêm vào giỏ" hoặc "Mua ngay". | Kiểm tra tính hợp lệ của SKU và số lượng. | Báo lỗi nếu số lượng chọn vượt quá giới hạn hoặc SKU không khả dụng. |
| **2. Xác nhận đơn** | Chọn địa chỉ, áp voucher, chọn COD. | Tạo mã `order_id` duy nhất (UUID), đóng gói mảng mặt hàng dạng JSON chuẩn hóa. | Nếu khách chưa đăng nhập, mở cửa sổ Modal yêu cầu xác thực. |
| **3. Xếp hàng** | Nhấn "Xác nhận thanh toán". | Ghi bản ghi vào bảng `order_requests` với trạng thái `QUEUED`. | Nếu mã đơn đã tồn tại (gửi trùng), bỏ qua thao tác chèn (`ON CONFLICT DO NOTHING`). |
| **4. Xử lý kho** | Chờ kết quả (Polling / SSE). | Worker nền đọc từ RabbitMQ, kiểm tra tồn và chuyển sang `PENDING` hoặc `OUT_OF_STOCK`. | Nếu hết hàng, thông báo rõ ràng cho khách và hoàn giỏ hàng. |

### 2.3 Theo dõi trạng thái đơn hàng và phản hồi đánh giá (Reviews)
Sau khi đơn hàng được xác nhận thành công (`PENDING`), khách hàng có thể theo dõi tiến độ qua các trạng thái: `PACKING` (Đang đóng gói) $\to$ `SHIPPED` (Đang vận chuyển) $\to$ `DELIVERED` (Đã giao hàng thành công).
* Khi đơn hàng chuyển sang `DELIVERED`, khách hàng có quyền gửi đánh giá chất lượng:
  * Đánh giá gồm điểm số (1 đến 5 sao) và nhận xét văn bản.
  * Mỗi dòng sản phẩm trong đơn (`order_item_id`) chỉ được phép đánh giá một lần duy nhất (`UNIQUE constraint`).
  * Nội dung đánh giá được tự động đưa qua API kiểm duyệt AI. Nếu an toàn, đánh giá lập tức được hiển thị công khai trên trang sản phẩm và cập nhật điểm sao trung bình. Nếu bị AI nghi ngờ gắn cờ, nội dung sẽ được giữ ở trạng thái `PENDING` để Quản trị viên thẩm định.

### 2.4 Nghiệp vụ xử lý sau bán hàng: Đổi trả và hoàn tiền (Returns & Refunds)
Nếu sản phẩm nhận được bị lỗi, hư hỏng hoặc không đúng mô tả, khách hàng có thể gửi yêu cầu đổi trả (`order_returns`) trực tiếp trên chi tiết đơn hàng:
* Khách hàng khai báo số lượng cần trả (phải nhỏ hơn hoặc bằng số lượng đã mua) kèm lý do chi tiết và hình ảnh đính kèm.
* Đơn đổi trả trải qua các trạng thái: `REQUESTED` $\to$ `APPROVED` (Người bán đồng ý) $\to$ `RECEIVED` (Shop đã nhận lại kiện hàng) $\to$ `COMPLETED` (Đã hoàn tiền và kiểm kê).
* Người bán có quyền quyết định số lượng hàng hoàn đạt tiêu chuẩn để tái nhập kho (`restocked_quantity`), đảm bảo hàng lỗi không bị nhập lại vào lượng tồn bán lẻ.

---

## CHƯƠNG 3: PHÂN TÍCH VÀ ĐẶC TẢ NGHIỆP VỤ NGƯỜI BÁN VÀ QUẢN TRỊ

### 3.1 Quy trình đăng ký và xét duyệt gian hàng (Shop Onboarding & KYC)
Nhằm bảo vệ quyền lợi người tiêu dùng và tuân thủ các quy định pháp luật về thương mại điện tử, NextShop áp dụng quy trình xác minh danh tính gian hàng (KYC) nghiêm ngặt:
1. **Gửi hồ sơ**: Người dùng có tài khoản `CUSTOMER` điền biểu mẫu đăng ký gian hàng tại `BecomeSellerModal`, cung cấp: Tên thương hiệu shop, ngành hàng kinh doanh chủ lực, số điện thoại liên hệ, mã số thuế doanh nghiệp hoặc số định danh cá nhân (CCCD), và địa chỉ kho lấy hàng.
2. **Xét duyệt hồ sơ**: Quản trị viên sàn kiểm tra tính hợp lệ của hồ sơ trên Admin Portal. Mỗi người dùng chỉ được có duy nhất một hồ sơ đang chờ duyệt tại một thời điểm (`one_pending_shop_application` unique partial index).
3. **Phê duyệt tự động hóa**: Khi Admin bấm chấp thuận, hệ thống thực thi trong một giao dịch cơ sở dữ liệu:
   * Chuyển trạng thái hồ sơ `shop_applications.status = 'APPROVED'`.
   * Tạo bản ghi mới trong bảng `shops` liên kết với tài khoản chủ sở hữu.
   * Nâng vai trò của người dùng từ `CUSTOMER` lên `SELLER`. Từ thời điểm này, tài khoản có quyền truy cập Kênh Người bán (`SellerDashboard`).

### 3.2 Quản trị danh mục và phiên bản sản phẩm (Product Versioning)
Một điểm sáng tạo trong thiết kế của NextShop là **Cơ chế Quản lý Phiên bản Sản phẩm (`product_versions`)**. Khi người bán chỉnh sửa thông tin một sản phẩm đang bán (ví dụ thay đổi tiêu đề, mô tả, ảnh):
* Hệ thống không ghi đè trực tiếp lên dữ liệu đang hiển thị nhằm tránh tình trạng người bán sửa nội dung thành hàng cấm/hàng giả trong lúc sản phẩm đang có người xem.
* Một phiên bản mới (`version = version + 1`) được sinh ra với trạng thái `PENDING` và được đưa qua phễu kiểm duyệt AI.
* Trong thời gian chờ duyệt, khách hàng trên sàn vẫn nhìn thấy và giao dịch bình thường với phiên bản công khai hiện tại (`PUBLISHED`). Khi phiên bản mới được duyệt, hệ thống chuyển phiên bản cũ sang `SUPERSEDED` và công bố bản mới, bảo đảm tính liên tục và an toàn tuyệt đối.

#### Bảng 3.1: Ma trận trạng thái kiểm duyệt nội dung sản phẩm
| Phiên bản mới nộp | Kết quả quét AI | Quyết định Admin | Trạng thái phiên bản | Nội dung khách nhìn thấy |
| :--- | :--- | :--- | :--- | :--- |
| Sản phẩm mới | Không gắn cờ | (Tự động duyệt) | `PUBLISHED` | Hiển thị ngay sản phẩm mới trên sàn. |
| Sản phẩm mới | Có gắn cờ | Chờ xem xét | `PENDING` | Chưa xuất hiện trên sàn (nằm trong tab Chờ duyệt). |
| Sản phẩm mới | Có gắn cờ | Từ chối (`REJECTED`) | `REJECTED` | Không bao giờ xuất hiện; người bán nhận thông báo lý do. |
| Chỉnh sửa sản phẩm | Có gắn cờ | Đang xem xét | Bản cũ: `PUBLISHED`<br>Bản mới: `PENDING` | Khách hàng tiếp tục nhìn thấy thông tin phiên bản cũ. |
| Chỉnh sửa sản phẩm | Có gắn cờ | Quản trị chấp thuận | Bản cũ: `SUPERSEDED`<br>Bản mới: `PUBLISHED` | Khách hàng lập tức nhìn thấy thông tin cập nhật mới. |

### 3.3 Quản lý đơn hàng và các chiến dịch xúc tiến bán lẻ
* **Quản lý đơn hàng**: Người bán có màn hình quản lý các đơn hàng phát sinh thuộc shop mình. Người bán thực hiện các thao tác chuyển trạng thái theo đúng chu trình: từ `PENDING` $\to$ `PACKING` (Đang chuẩn bị hàng) $\to$ `SHIPPED` (Bàn giao cho đơn vị vận chuyển).
* **Quản lý tiếp thị & Flash Sale**: Người bán có thể tạo các chiến dịch khuyến mãi (`sale_campaigns`) có khung thời gian bắt đầu và kết thúc xác định. Trong mỗi chiến dịch, người bán đăng ký các SKU tham gia và gán hệ số nhu cầu dự kiến (`expected_demand_multiplier`). Chỉ số này là đầu vào quan trọng cho hệ thống hỗ trợ ra quyết định tồn kho ở Chương 6.

### 3.4 Nghiệp vụ quản trị viên sàn (Admin Operations Portal)
Cổng Quản trị viên đóng vai trò là "tháp chỉ huy" của toàn bộ hệ thống, cung cấp 5 phân hệ chức năng:

#### Bảng 3.2: Danh mục chức năng Admin Portal
| Phân hệ chức năng | Mô tả nghiệp vụ | Đầu ra & Tác động hệ thống |
| :--- | :--- | :--- |
| **1. Xét duyệt mở Shop** | Tra cứu hồ sơ KYC của người bán, đối chiếu mã số thuế và thông tin định danh. | Phê duyệt cấp quyền Seller hoặc từ chối có lý do giải trình. |
| **2. Quản lý Gian hàng** | Danh sách toàn bộ các shop đang hoạt động, theo dõi tình trạng mở/khóa shop. | Đảm bảo tính minh bạch và tuân thủ chính sách sàn. |
| **3. Kiểm duyệt nội dung** | Bảng điều khiển tập trung các bài đăng và đánh giá bị AI gắn cờ vi phạm. | Xem lý do AI gắn cờ, duyệt cho phép hiển thị hoặc gỡ bỏ vi phạm. |
| **4. Thống kê & Báo cáo** | Giám sát các chỉ số GMV (Tổng giá trị giao dịch), tỷ lệ đơn thành công, tỷ lệ hoàn hủy. | Báo cáo trực quan phục vụ ra quyết định điều hành sàn. |
| **5. Hỗ trợ trực tuyến** | Hệ thống Chat trực tiếp tiếp nhận phản ánh, khiếu nại của khách hàng và người bán. | Đánh dấu trạng thái xử lý hội thoại, gửi phản hồi hỗ trợ tức thì. |

### 3.5 Ma trận phân quyền truy cập (RBAC - Role-Based Access Control)

#### Bảng 3.3: Ma trận phân quyền chi tiết theo vai trò
| Chức năng hệ thống | Khách vãng lai (Guest) | Người mua (CUSTOMER) | Người bán (SELLER) | Quản trị viên (ADMIN) |
| :--- | :---: | :---: | :---: | :---: |
| Xem danh mục & Chi tiết sản phẩm | Có | Có | Có | Có |
| Quản lý giỏ hàng & Đặt hàng | Không | Có | Có | Có |
| Xem lịch sử đơn mua cá nhân | Không | Có | Có | Có |
| Đánh giá & Yêu cầu đổi trả đơn mua | Không | Có | Có | Có |
| Gửi hồ sơ xin mở gian hàng | Không | Có | Đã là Seller | Không áp dụng |
| Quản lý sản phẩm & Tồn kho của shop | Không | Không | Chỉ shop của mình | Xem toàn sàn |
| Cập nhật trạng thái giao đơn hàng | Không | Không | Chỉ đơn của mình | Toàn quyền can thiệp |
| Tạo chiến dịch Sale / Nhập kho SKU | Không | Không | Chỉ shop của mình | Không |
| Phê duyệt hồ sơ mở shop (KYC) | Không | Không | Không | Toàn quyền |
| Phê duyệt nội dung vi phạm (AI Flag) | Không | Không | Không | Toàn quyền |
| Quản trị hệ thống & Xem báo cáo sàn | Không | Không | Không | Toàn quyền |

---

## CHƯƠNG 4: CƠ CHẾ XỬ LÝ ĐƠN HÀNG CẠNH TRANH VÀ KIỂM SOÁT TỒN KHO

```mermaid
sequenceDiagram
    autonumber
    actor Buyer1 as Người mua A
    actor Buyer2 as Người mua B
    participant API as Order API
    participant DB as SQLite (.nextshop.sqlite)
    participant MQ as RabbitMQ Queue
    participant Worker as Order Worker

    Note over DB: Ban đầu SKU-1 có on_hand = 1, reserved = 0 (Khả dụng = 1)
    Buyer1->>API: Đặt hàng SKU-1 (SL: 1)
    Buyer2->>API: Đặt hàng SKU-1 (SL: 1)
    API->>DB: INSERT order_requests (A, QUEUED)
    API->>DB: INSERT order_requests (B, QUEUED)
    API-->>Buyer1: Phản hồi 202 Đã xếp hàng (QUEUED)
    API-->>Buyer2: Phản hồi 202 Đã xếp hàng (QUEUED)

    Worker->>MQ: Nhận thông điệp đơn hàng A
    Note over Worker,DB: Giao dịch BEGIN IMMEDIATE (Khóa ghi độc quyền)
    Worker->>DB: Kiểm tra: on_hand (1) - reserved (0) >= 1 (HỢP LỆ)
    Worker->>DB: UPDATE inventory SET reserved = reserved + 1 (reserved = 1)
    Worker->>DB: UPDATE order_requests SET status = 'PENDING'
    Note over Worker,DB: COMMIT giao dịch
    Worker->>MQ: Xác nhận ack(message A)

    Worker->>MQ: Nhận thông điệp đơn hàng B
    Note over Worker,DB: Giao dịch BEGIN IMMEDIATE (Khóa ghi độc quyền)
    Worker->>DB: Kiểm tra: on_hand (1) - reserved (1) = 0 < 1 (HẾT HÀNG)
    Worker->>DB: UPDATE order_requests SET status = 'OUT_OF_STOCK'
    Note over Worker,DB: COMMIT giao dịch
    Worker->>MQ: Xác nhận ack(message B)
```

### 4.1 Vòng đời đơn hàng và ma trận tác động số lượng tồn kho
Trong các hệ thống bán hàng sơ khai, số lượng tồn kho chỉ có một trường duy nhất `quantity`. Khi khách đặt hàng thì trừ ngay, nếu khách hủy thì cộng lại. Cách làm này tiềm ẩn rủi ro rất lớn: nếu đơn hàng bị hủy khi hàng đang được đóng gói hoặc đang vận chuyển, dữ liệu kho sẽ bị lệch nghiêm trọng so với thực tế vật lý.

NextShop thiết kế mô hình tồn kho chuyên nghiệp gồm 3 chỉ số độc lập:
$$\text{available (Khả dụng)} = \text{on\_hand (Tồn thực tế trong kho)} - \text{reserved (Số lượng đã giữ chỗ cho đơn)}$$

#### Bảng 4.1: Ma trận trạng thái đơn hàng và biến động tồn kho
| Trạng thái đơn | Ý nghĩa nghiệp vụ | Biến động `reserved` | Biến động `on_hand` | Tồn khả dụng `available` |
| :--- | :--- | :---: | :---: | :---: |
| `QUEUED` | Đơn mới gửi, đang đợi Worker thẩm định | Không đổi | Không đổi | Không đổi |
| `PENDING` | Đã giữ chỗ hàng thành công | $+\text{quantity}$ | Không đổi | Giảm $-\text{quantity}$ |
| `OUT_OF_STOCK` | Không đủ hàng để giữ chỗ | Không đổi | Không đổi | Không đổi |
| `PACKING` | Shop đang đóng gói kiện hàng | Giữ nguyên | Giữ nguyên | Giữ nguyên |
| `SHIPPED` | Hàng đã xuất kho giao cho shipper | $-\text{quantity}$ | $-\text{quantity}$ | Không đổi |
| `DELIVERED` | Khách đã nhận hàng thành công | Không đổi | Không đổi | Không đổi |
| `CANCELLED` | Hủy đơn (khi đang ở PENDING/PACKING) | $-\text{quantity}$ | Không đổi | Tăng $+\text{quantity}$ |

### 4.2 Bài toán tranh chấp tài nguyên sản phẩm cuối cùng (The Last Unit Race Condition)
Giả sử một chiếc điện thoại iPhone phiên bản giới hạn chỉ còn **1 sản phẩm duy nhất** trong kho (`on_hand = 1, reserved = 0`). Đúng thời điểm 12:00:00 Flash Sale bắt đầu, Người mua A và Người mua B cùng lúc bấm nút xác nhận thanh toán.
* **Nguy cơ nếu không có cơ chế kiểm soát**: Cả hai luồng xử lý cùng đọc thấy `available = 1`. Cả hai đều thỏa mãn điều kiện và cùng thực hiện trừ kho. Kết quả là 2 đơn hàng được xác nhận nhưng kho chỉ có 1 sản phẩm. Một khách hàng sẽ bị hủy đơn sau đó, tạo ra bức xúc rất lớn.
* **Giải pháp của NextShop**:
  1. Yêu cầu đặt hàng từ cả A và B chỉ được lưu vào bảng đệm `order_requests` với trạng thái chờ `QUEUED`.
  2. Việc thẩm định tồn kho được giao hoàn toàn cho **Order Worker** xử lý tuần tự qua hàng đợi thông điệp RabbitMQ có cờ `x-single-active-consumer: true`.
  3. Khi Worker xử lý một đơn hàng, thao tác kiểm tra và giữ chỗ được bao bọc trong giao dịch có khóa tức thời:
     ```javascript
     this.transaction(() => {
       const request = this.get(id);
       if (request.status !== 'QUEUED') return request.status;
       const items = JSON.parse(request.items);
       // Kiểm tra tồn kho khả dụng tức thời
       if (items.some(({ sku, quantity }) => (available.get(sku, request.shop_id)?.available ?? 0) < quantity)) {
         return this.recordStatus(id, 'OUT_OF_STOCK', request.buyer_id);
       }
       // Khóa giữ chỗ thành công
       for (const { sku, quantity } of items) reserve.run(quantity, sku);
       return this.recordStatus(id, 'PENDING', request.buyer_id);
     });
     ```
  4. Nhờ đó, người đến trước 1 mili-giây sẽ giành được quyền giữ chỗ (`PENDING`), `reserved` tăng lên 1 khiến tồn khả dụng về 0. Người đến sau lập tức nhận trạng thái `OUT_OF_STOCK` mà không gây ra bất kỳ sai lệch dữ liệu nào.

### 4.3 Kiến trúc hàng đợi thông điệp RabbitMQ và xử lý đơn bất đồng bộ
Kiến trúc hàng đợi trong `src/server/order-worker.mjs` được thiết kế theo các tiêu chuẩn công nghiệp:
* **Hàng đợi bền vững (Durable Queue)**: Queue `nextshop.order-requests` được khai báo `durable: true`, bảo đảm nếu broker RabbitMQ khởi động lại thì toàn bộ danh sách mã đơn đang chờ không bị mất mát.
* **Xác nhận thủ công (Manual Acknowledgement)**: Worker chỉ gọi `consumer.ack(message)` sau khi giao dịch cơ sở dữ liệu đã commit thành công. Nếu worker bị sập nguồn giữa chừng, thông điệp sẽ được RabbitMQ tự động phân phối lại cho worker dự phòng.
* **Kênh xác nhận xuất bản (Publisher Confirms)**: Chiều gửi thông điệp sử dụng `createConfirmChannel()` để đảm bảo thông điệp đã nằm an toàn trên đĩa của RabbitMQ trước khi đánh dấu xuất bản thành công.

### 4.4 Kiểm soát giao dịch SQLite `BEGIN IMMEDIATE` và tính Idempotent
SQLite mặc định sử dụng `BEGIN DEFERRED`, nghĩa là giao dịch chỉ thực sự xin khóa ghi khi câu lệnh `UPDATE/INSERT` đầu tiên được thực thi. Điều này dễ dẫn đến lỗi `SQLITE_BUSY` khi hai tiến trình cùng đọc rồi cùng muốn nâng cấp lên khóa ghi.
* Trong `src/server/order-store.mjs`, phương thức `transaction()` luôn bắt đầu bằng lệnh:
  ```sql
  BEGIN IMMEDIATE;
  ```
  Lệnh này giúp tiến trình lập tức giành được khóa ghi độc quyền ngay từ đầu giao dịch. Các tiến trình khác sẽ kiên nhẫn chờ đợi tối đa 5000ms (`PRAGMA busy_timeout = 5000`) trước khi thử lại, loại bỏ hoàn toàn hiện tượng deadlock.
* **Tính Idempotent (Chống trùng lặp)**: Nếu mạng gặp sự cố khiến một thông điệp đơn hàng bị gửi 2 lần vào RabbitMQ, khi Worker nhận lại mã đơn cũ, câu lệnh:
  ```javascript
  if (request.status !== 'QUEUED') return request.status;
  ```
  sẽ ngay lập tức trả về trạng thái đã cam kết trước đó mà không thực hiện trừ kho lần thứ hai.

---

## CHƯƠNG 5: THIẾT KẾ HỆ THỐNG VÀ CƠ SỞ DỮ LIỆU

### 5.1 Kiến trúc tổng thể hệ thống (System Architecture)

```mermaid
graph TB
    subgraph ClientLayer["Lớp Trình Duyệt / Người Dùng (Client Layer)"]
        BuyerUI["Khách Hàng (Buyer UI)"]
        SellerUI["Người Bán (Seller UI)"]
        AdminUI["Quản Trị (Admin UI)"]
    end

    subgraph AppLayer["Lớp Ứng Dụng (Next.js 16 App Router)"]
        AppRouter["Server & Client Components"]
        API_Chat["/api/chat (Hỗ trợ trực tuyến)"]
        API_Mod["/api/moderation (Kiểm duyệt AI)"]
        AuthCtx["AuthContext & RBAC"]
    end

    subgraph AsyncLayer["Lớp Xử Lý Bất Đồng Bộ (Async Processing)"]
        RabbitMQ[("RabbitMQ Broker\n(nextshop.order-requests)")]
        OrderWorker["Order Worker Service\n(order-worker.mjs)"]
    end

    subgraph DataLayer["Lớp Dữ Liệu & Dịch Vụ Ngoài"]
        SQLiteDB[("SQLite Database Engine\n(.nextshop.sqlite / schema.sql)")]
        OpenAI["OpenAI API Service\n(omni-moderation-latest)"]
    end

    BuyerUI --> AppRouter
    SellerUI --> AppRouter
    AdminUI --> AppRouter

    AppRouter --> API_Mod
    AppRouter --> API_Chat
    API_Mod --> OpenAI

    AppRouter -->|Ghi nhận đơn QUEUED| SQLiteDB
    OrderWorker -->|Quét đơn & Bắn Queue| RabbitMQ
    RabbitMQ -->|Tiêu thụ thông điệp| OrderWorker
    OrderWorker -->|Khóa giao dịch & Giữ kho| SQLiteDB
```

### 5.2 Sơ đồ Luồng Dữ liệu (DFD - Data Flow Diagrams)

#### DFD Mức 0 (Sơ đồ ngữ cảnh):
Hệ thống NextShop là trung tâm tiếp nhận yêu cầu từ 3 tác nhân người dùng (Buyer, Seller, Admin) và giao tiếp với 2 dịch vụ nền tảng bên ngoài (RabbitMQ Broker và OpenAI Moderation API).

#### DFD Mức 1 (Phân rã chức năng nghiệp vụ):
* **Luồng 1.0 (Xác thực & Quản trị hồ sơ)**: Tiếp nhận thông tin định danh, duy trì phiên làm việc, cấp phát quyền hạn tương ứng.
* **Luồng 2.0 (Quản lý Danh mục & Sản phẩm)**: Người bán nộp thông tin sản phẩm $\to$ Gửi dữ liệu sang dịch vụ kiểm duyệt AI $\to$ Lưu phiên bản vào CSDL $\to$ Admin duyệt bài vi phạm $\to$ Công bố sản phẩm cho Buyer tìm kiếm.
* **Luồng 3.0 (Đặt hàng & Điều phối tồn kho)**: Buyer gửi đơn $\to$ Lưu đơn tạm $\to$ Đẩy thông điệp vào RabbitMQ $\to$ Worker kiểm tra tồn khả dụng $\to$ Khóa giữ chỗ kho $\to$ Seller đóng gói và giao hàng.
* **Luồng 4.0 (Đổi trả & Đánh giá sau mua)**: Đơn hàng hoàn tất $\to$ Khách gửi đánh giá (chạy qua AI) hoặc yêu cầu hoàn hàng $\to$ Shop thẩm định và tái nhập kho.

### 5.3 Mô hình Quan hệ Thực thể (ERD)

```mermaid
erDiagram
    users ||--o{ user_sessions : "has"
    users ||--o{ shipping_addresses : "has"
    users ||--o{ shop_applications : "applies"
    users ||--o| shops : "owns"
    users ||--o{ product_versions : "submits"
    users ||--o{ reviews : "writes"
    users ||--o{ stock_receipts : "creates"

    shops ||--o{ products : "sells"
    shops ||--o{ sale_campaigns : "launches"
    shops ||--o{ inventory : "manages"

    products ||--|{ product_versions : "contains"
    products ||--|{ product_skus : "has_variants"

    product_versions ||--o{ product_images : "has_images"
    product_versions ||--o{ moderation_cases : "evaluated_in"

    product_skus ||--o{ inventory : "tracks_stock"
    product_skus ||--o{ order_items : "purchased_in"
    product_skus ||--o{ sale_campaign_skus : "discounted_in"

    order_requests ||--|{ order_items : "includes"
    order_requests ||--o{ order_events : "logs_history"

    order_items ||--o| order_returns : "can_return"
    order_items ||--o| reviews : "can_review"

    reviews ||--o{ moderation_cases : "evaluated_in"
    sale_campaigns ||--|{ sale_campaign_skus : "applies_to"
```

### 5.4 Từ điển Dữ liệu chi tiết (Data Dictionary - 15 Bảng)

Dưới đây là đặc tả chi tiết cấu trúc 15 bảng trong [schema.sql](file:///c:/Users/admin/Downloads/TMDT/schema.sql):

#### 1. Bảng `users` (Quản lý người dùng hệ thống)
| Tên cột | Kiểu dữ liệu | Ràng buộc | Diễn giải ý nghĩa |
| :--- | :--- | :--- | :--- |
| `id` | TEXT | PRIMARY KEY | Định danh người dùng (UUID hoặc chuỗi duy nhất). |
| `email` | TEXT | UNIQUE, COLLATE NOCASE | Địa chỉ thư điện tử, không phân biệt hoa thường. |
| `display_name` | TEXT | NOT NULL, CHECK(length > 0) | Tên hiển thị người dùng, không được để trống. |
| `password_hash` | TEXT | NOT NULL | Chuỗi băm mật khẩu bảo mật. |
| `role` | TEXT | NOT NULL, DEFAULT 'CUSTOMER' | Vai trò: `CUSTOMER`, `SELLER`, hoặc `ADMIN`. |
| `phone` | TEXT | NULL | Số điện thoại liên lạc. |
| `created_at` | TEXT | DEFAULT CURRENT_TIMESTAMP | Thời điểm đăng ký tài khoản. |

#### 2. Bảng `shipping_addresses` (Sổ địa chỉ người mua)
* `id` (TEXT, PK): Mã địa chỉ.
* `user_id` (TEXT, FK $\to$ `users.id` ON DELETE CASCADE): Chủ sở hữu địa chỉ.
* `receiver_name`, `phone`, `address_line`, `ward`, `district`, `city`: Thông tin chi tiết nơi nhận.
* `label` (TEXT): Nhãn địa chỉ (`HOME`, `WORK`, `OTHER`).
* `is_default` (INTEGER): Cờ địa chỉ mặc định (0 hoặc 1). Áp dụng chỉ mục bán phần duy nhất: `CREATE UNIQUE INDEX one_default_shipping_address ON shipping_addresses(user_id) WHERE is_default = 1;` đảm bảo mỗi user chỉ có đúng 1 địa chỉ mặc định.

#### 3. Bảng `shop_applications` (Hồ sơ đăng ký mở gian hàng)
* `id` (TEXT, PK): Mã hồ sơ.
* `applicant_id` (TEXT, FK $\to$ `users.id`): Người nộp đơn.
* `shop_name`, `category`, `phone`, `tax_or_id`, `pickup_address`: Thông tin pháp lý gian hàng.
* `status` (TEXT): `PENDING`, `APPROVED`, `REJECTED`.
* `decided_at`, `decided_by` (FK $\to$ `users.id`), `decision_reason`: Thông tin thẩm định của Admin.
* Ràng buộc duy nhất: `one_pending_shop_application` đảm bảo 1 tài khoản chỉ có 1 đơn đang chờ duyệt.

#### 4. Bảng `shops` (Gian hàng đang hoạt động)
* `id` (TEXT, PK), `owner_id` (TEXT, FK $\to$ `users.id`), `application_id` (TEXT, UNIQUE FK $\to$ `shop_applications.id`), `name`, `category`, `phone`, `pickup_address`, `created_at`.

#### 5. Bảng `products` (Định danh gốc sản phẩm)
* `id` (TEXT, PK), `shop_id` (TEXT, FK $\to$ `shops.id`), `slug` (TEXT), `category` (TEXT), `created_at`, `archived_at`. Ràng buộc duy nhất: `UNIQUE(shop_id, slug)`.

#### 6. Bảng `product_versions` (Các phiên bản nội dung sản phẩm)
* `id` (TEXT, PK): Mã phiên bản.
* `product_id` (TEXT, FK $\to$ `products.id`): Thuộc sản phẩm gốc.
* `version` (INTEGER): Số thứ tự phiên bản (1, 2, 3...). Ràng buộc `UNIQUE(product_id, version)`.
* `title`, `description`: Nội dung mô tả.
* `status` (TEXT): `PENDING`, `PUBLISHED`, `REJECTED`, `SUPERSEDED`.
* Ràng buộc duy nhất: `one_published_product_version` đảm bảo mỗi sản phẩm chỉ có tối đa 1 phiên bản đang được xuất bản tại một thời điểm.

#### 7. Bảng `product_images` (Thư viện hình ảnh theo phiên bản)
* `version_id` (TEXT, FK $\to$ `product_versions.id` ON DELETE CASCADE).
* `position` (INTEGER, CHECK >= 0): Thứ tự hiển thị ảnh (0 là ảnh đại diện).
* `image_url` (TEXT): Đường dẫn liên kết hoặc dữ liệu ảnh. Khóa chính phức hợp: `PRIMARY KEY (version_id, position)`.

#### 8. Bảng `product_skus` (Biến thể hàng hóa và giá)
* `sku` (TEXT, PK): Mã phân loại hàng hóa (SKU code).
* `product_id` (TEXT, FK $\to$ `products.id`), `variant_name`, `price_vnd` (INTEGER, CHECK >= 0).
* `supplier_lead_days` (INTEGER): Số ngày nhà cung cấp giao hàng đến kho.
* `safety_stock` (INTEGER): Định mức tồn kho an toàn tối thiểu.

#### 9. Bảng `inventory` (Quản lý tồn kho SKU)
* `sku` (TEXT, PK), `shop_id` (TEXT, NOT NULL).
* `on_hand` (INTEGER, CHECK >= 0): Số lượng tồn vật lý thực tế trong kho.
* `reserved` (INTEGER, DEFAULT 0, CHECK: `reserved BETWEEN 0 AND on_hand`): Số lượng tồn đang giữ chỗ cho các đơn hàng chưa xuất kho.

#### 10. Bảng `order_requests` (Yêu cầu đặt hàng)
* `id` (TEXT, PK): Mã đơn hàng (UUID).
* `buyer_id` (TEXT, NOT NULL), `shop_id` (TEXT, NOT NULL).
* `items` (TEXT, NOT NULL): Mảng JSON lưu danh sách SKU và số lượng đặt mua đã được chuẩn hóa sắp xếp.
* `status` (TEXT): `QUEUED`, `OUT_OF_STOCK`, `PENDING`, `PACKING`, `SHIPPED`, `DELIVERED`, `CANCELLED`.
* `created_at` (TEXT). Chỉ mục tối ưu: `CREATE INDEX order_requests_shop_date ON order_requests(shop_id, created_at);`.

#### 11. Bảng `order_events` (Nhật ký hành trình đơn hàng)
* `id` (INTEGER, PK AUTOINCREMENT), `order_id` (TEXT, FK $\to$ `order_requests.id`), `actor_id` (TEXT), `status` (TEXT), `created_at` (TEXT). Bảng này phục vụ việc truy vết vết kiểm toán (Audit Trail) chính xác ai đã đổi trạng thái đơn vào thời điểm nào.

#### 12. Bảng `order_items` (Chi tiết các mặt hàng trong đơn)
* `id` (TEXT, PK), `order_id` (TEXT, FK $\to$ `order_requests.id`), `sku` (TEXT, FK $\to$ `product_skus.sku`), `quantity` (INTEGER > 0), `unit_price_vnd` (INTEGER >= 0), `cancelled_quantity` (INTEGER), `cancellation_reason` (TEXT).

#### 13. Bảng `order_returns` (Yêu cầu đổi trả và hoàn tiền)
* `id` (TEXT, PK), `order_item_id` (TEXT, FK $\to$ `order_items.id`), `quantity` (INTEGER > 0), `reason` (TEXT), `status` (TEXT: `REQUESTED`, `APPROVED`, `RECEIVED`, `COMPLETED`, `REJECTED`), `restocked_quantity` (INTEGER), `requested_at`, `completed_at`.

#### 14. Bảng `stock_receipts` (Phiếu nhập kho bổ sung)
* `id` (TEXT, PK), `sku` (TEXT, FK $\to$ `inventory.sku`), `quantity` (INTEGER > 0), `status` (TEXT: `EXPECTED`, `RECEIVED`, `CANCELLED`), `expected_at`, `received_at`, `created_by` (FK $\to$ `users.id`).

#### 15. Bảng `reviews` và `moderation_cases` (Đánh giá và kiểm duyệt nội dung)
* `reviews`: `id` (TEXT, PK), `order_item_id` (TEXT, UNIQUE FK $\to$ `order_items.id`), `author_id` (TEXT, FK $\to$ `users.id`), `rating` (INTEGER 1-5), `comment` (TEXT), `status` (`PENDING`, `PUBLISHED`, `REJECTED`).
* `moderation_cases`: `id` (TEXT, PK), `product_version_id` (FK), `review_id` (FK), `ai_model` (TEXT), `ai_flagged` (0/1), `ai_categories_json` (TEXT JSON), `status` (`PENDING`, `APPROVED`, `REJECTED`), `decided_by` (FK), `decision_reason`, `decided_at`. Ràng buộc toàn vẹn logic: `CHECK ((product_version_id IS NULL) <> (review_id IS NULL))` đảm bảo mỗi ca kiểm duyệt gắn đúng với một sản phẩm hoặc một đánh giá, không được phép rỗng cả hai hoặc gắn cả hai.

---

## CHƯƠNG 6: TÍCH HỢP TRÍ TUỆ NHÂN TẠO VÀ HỖ TRỢ RA QUYẾT ĐỊNH (DSS)

```mermaid
flowchart TD
    Submit[Người dùng gửi Sản phẩm / Đánh giá mới] --> Extract[Trích xuất toàn bộ Text và Thư viện Ảnh]
    Extract --> CallAI[Gửi đa phương thức tới OpenAI omni-moderation-latest]
    CallAI --> CheckFlag{AI có gắn cờ flagged: true?}
    CheckFlag -- Không vi phạm --> AutoPublish[Tự động Xuất bản PUBLISHED]
    AutoPublish --> Live[Hiển thị ngay trên sàn]
    CheckFlag -- Có vi phạm --> Flagged[Ghi nhận vào moderation_cases: PENDING]
    Flagged --> AdminQueue[Đưa vào hàng đợi Admin Moderation Panel]
    AdminQueue --> HumanDecision{Quản trị viên thẩm định thủ công}
    HumanDecision -- Đồng ý duyệt --> ApprovePublish[Chuyển trạng thái APPROVED -> PUBLISHED]
    HumanDecision -- Xác nhận vi phạm --> RejectContent[Chuyển trạng thái REJECTED + Lưu lý do]
    RejectContent --> NotifyUser[Gửi phản hồi từ chối cho người đăng]
```

### 6.1 Mô hình kiểm duyệt nội dung đa phương thức (OpenAI Omnimoderation)
Trong tệp `src/app/api/moderation/route.ts`, NextShop tích hợp mô hình `omni-moderation-latest` tiên tiến nhất từ OpenAI:
* **Xử lý đồng thời văn bản và hình ảnh**:
  * Văn bản bao gồm: Tiêu đề sản phẩm, thương hiệu, mô tả chi tiết, các điểm nhấn thông số kỹ thuật và các biến thể tùy chọn.
  * Hình ảnh bao gồm: Ảnh bìa đại diện và toàn bộ thư viện ảnh đính kèm (hỗ trợ liên kết HTTPS an toàn hoặc chuỗi nhúng Base64 chuẩn hóa).
* **Kiểm soát an toàn tầng API**:
  * Giới hạn kích thước Body yêu cầu tối đa 16MB (`maxBody = 16_000_000`).
  * Giới hạn độ dài văn bản tối đa 12.000 ký tự và tối đa 8 hình ảnh cho mỗi lần kiểm tra.
  * Cài đặt cơ chế tự động hủy yêu cầu sau 25 giây (`AbortSignal.timeout(25_000)`) để chống treo tài nguyên máy chủ khi mạng gián đoạn.
* **Danh mục phát hiện vi phạm**:
  Hệ thống phát hiện và bóc tách tự động các hành vi độc hại theo danh mục tiêu chuẩn của OpenAI: `hate` (thù địch), `harassment` (quấy rối), `self-harm` (tự hại), `sexual` (khiêu dâm/nhạy cảm), `violence` (bạo lực/vũ khí).

### 6.2 Quy trình kiểm duyệt kết hợp Người - Máy (Human-in-the-Loop Moderation)
Hệ thống không phó mặc hoàn toàn cho AI để tránh tình trạng "phạt nhầm" các sản phẩm hoàn toàn hợp lệ nhưng sử dụng từ ngữ đặc thù chuyên ngành:
1. Nếu kết quả quét AI trả về an toàn (`flagged: false` và không có category nào kích hoạt): Nội dung lập tức được chuyển thẳng sang trạng thái `PUBLISHED`.
2. Nếu AI phát hiện nghi vấn (`flagged: true`):
   * Nội dung được đưa vào bảng `moderation_cases` với trạng thái `PENDING`.
   * Giao diện [ModerationPanel.tsx](file:///c:/Users/admin/Downloads/TMDT/src/components/admin/ModerationPanel.tsx) hiển thị trực quan các thẻ bị gắn cờ kèm tên danh mục vi phạm do AI cảnh báo (ví dụ: *AI gắn cờ · violence*).
   * Quản trị viên xem trực tiếp hình ảnh, đọc mô tả và đưa ra phán quyết cuối cùng: Bấm **"Duyệt"** nếu nội dung hợp lệ, hoặc nhập lý do giải trình và bấm **"Từ chối"**. Toàn bộ thời điểm duyệt, người duyệt và lý do đều được lưu trữ đầy đủ để phục vụ kiểm toán nội bộ.

### 6.3 Mô hình hỗ trợ quyết định: Dự báo nhu cầu bổ sung hàng hóa
Để hỗ trợ chủ shop giải quyết bài toán tồn kho, hệ thống cài đặt công thức toán học tính toán nhu cầu đặt hàng an toàn dựa trên thời gian giao hàng của nhà sản xuất (*Lead Time*) và nhu cầu tăng vọt trong đợt Sale:

$$\text{Tồn khả dụng hiện tại } A = \text{on\_hand} - \text{reserved}$$
$$\text{Nhu cầu dự kiến ngày thường } D = \text{Tốc độ bán trung bình ngày}$$
$$\text{Nhu cầu trong thời gian chờ hàng } DL = D \times \text{supplier\_lead\_days}$$
$$\text{Điểm đặt hàng lại (Reorder Point - ROP)} = DL + \text{safety\_stock}$$
$$\text{Khi có chiến dịch khuyến mãi (Campaign Multiplier } M): \text{Nhu cầu điều chỉnh } D_{sale} = DL \times M + \text{safety\_stock}$$
$$\text{Số lượng gợi ý cần nhập thêm } Q_{suggest} = \max(0, D_{sale} - A)$$

#### Bảng 6.2: Bảng tính toán ví dụ gợi ý nhập hàng trước chiến dịch Flash Sale
| Mã SKU | Tồn kho thực (`on_hand`) | Đang giữ chỗ (`reserved`) | Tồn khả dụng ($A$) | Thời gian giao ($L$ ngày) | Tồn an toàn (`safety_stock`) | Hệ số Sale ($M$) | Nhu cầu dự báo ($D_{sale}$) | Số lượng gợi ý nhập ($Q_{suggest}$) | Khuyến nghị hành động |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **SKU-IP15** | 15 | 10 | **5** | 3 ngày | 10 | 3.0x | 40 | **35** | **CẢNH BÁO NGUY CƠ CHÁY HÀNG CAO** – Cần lập phiếu nhập hàng gấp trước 3 ngày. |
| **SKU-CASE** | 120 | 20 | **100** | 2 ngày | 20 | 2.0x | 60 | **0** | **TỒN KHO AN TOÀN** – Lượng hàng hiện tại đủ đáp ứng nhu cầu chiến dịch. |
| **SKU-CHG** | 30 | 5 | **25** | 5 ngày | 15 | 2.5x | 55 | **30** | **CẦN BỔ SUNG** – Dự kiến thiếu hụt 30 sản phẩm khi chiến dịch đạt đỉnh. |

### 6.4 Phân tích báo cáo quản trị: Tỷ lệ hoàn/hủy và doanh thu gian hàng
NextShop cung cấp các chỉ tiêu quản trị vận hành cốt lõi:
1. **Tỷ lệ hủy đơn trước khi giao (Pre-shipment Cancellation Rate)**:
   $$\text{Tỷ lệ hủy} = \frac{\text{Số đơn trạng thái CANCELLED}}{\text{Tổng số đơn PENDING + PACKING + CANCELLED}} \times 100\%$$
   Chỉ số này cảnh báo tình trạng người bán chậm đóng gói hoặc hàng bị lỗi khi chuẩn bị xuất kho.
2. **Tỷ lệ đổi trả hàng sau giao (Post-delivery Return Rate)**:
   $$\text{Tỷ lệ hoàn trả} = \frac{\sum \text{quantity trong order\_returns}}{\sum \text{quantity trong các đơn DELIVERED}} \times 100\%$$
   Chỉ số này là thước đo cảnh báo chất lượng sản phẩm thực tế kém hoặc hình ảnh quảng cáo sai lệch.
3. **Doanh thu thuần thực thu (Net Realized GMV)**:
   $$\text{Doanh thu thuần} = \sum_{\text{Đơn DELIVERED}} (\text{Giá trị đơn}) - \sum_{\text{Đơn hoàn thành công}} (\text{Giá trị tiền hoàn})$$

---

## CHƯƠNG 7: CÀI ĐẶT, TRIỂN KHAI VÀ HƯỚNG DẪN VẬN HÀNH

### 7.1 Cấu trúc mã nguồn dự án

#### Bảng 7.1: Bố cục cấu trúc thư mục mã nguồn NextShop
| Thư mục / Tập tin | Trách nhiệm và vai trò trong hệ thống |
| :--- | :--- |
| [schema.sql](file:///c:/Users/admin/Downloads/TMDT/schema.sql) | Tập lệnh DDL khởi tạo toàn bộ 15 bảng, chỉ mục và ràng buộc toàn vẹn của CSDL SQLite. |
| `src/server/order-store.mjs` | Lớp trừu tượng hóa kho dữ liệu đơn hàng và tồn kho, cài đặt giao dịch `BEGIN IMMEDIATE`. |
| `src/server/order-worker.mjs` | Dịch vụ Worker nền độc lập, kết nối broker RabbitMQ để tiêu thụ và xác nhận đơn hàng. |
| `src/server/order-store.test.mjs` | Bộ kịch bản kiểm thử tự động đa luồng (Worker Threads) kiểm tra tính đúng đắn khi tranh chấp tồn kho. |
| `src/app/page.tsx` | Trang chủ điều hướng thông minh theo vai trò và trạng thái phiên đăng nhập. |
| `src/app/api/moderation/route.ts` | API Endpoint xử lý trung gian kiểm duyệt nội dung văn bản và hình ảnh với OpenAI. |
| `src/components/pdp/` | Các thành phần hiển thị chi tiết sản phẩm, thư viện ảnh và hộp mua hàng (`BuyBox.tsx`). |
| `src/components/cart/CartView.tsx` | Màn hình quản lý giỏ hàng và thực hiện thủ tục đặt hàng. |
| `src/components/seller/` | Màn hình Kênh Người bán: Đăng sản phẩm, theo dõi đơn, tồn kho và marketing. |
| `src/components/admin/` | Màn hình Quản trị viên: Quản lý shop KYC và bảng điều khiển kiểm duyệt [ModerationPanel.tsx](file:///c:/Users/admin/Downloads/TMDT/src/components/admin/ModerationPanel.tsx). |
| `src/context/AuthContext.tsx` | Quản lý trạng thái phiên đăng nhập và phân quyền RBAC phía máy khách. |

### 7.2 Cấu hình môi trường và các tham số vận hành
Tạo tệp `.env.local` tại thư mục gốc với các tham số cấu hình:
```properties
# Khóa API OpenAI phục vụ kiểm duyệt nội dung tự động
OPENAI_API_KEY=sk-proj-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Đường dẫn tệp cơ sở dữ liệu SQLite cục bộ (mặc định tại thư mục gốc)
NEXTSHOP_DB_PATH=.nextshop.sqlite

# Địa chỉ kết nối broker RabbitMQ (mặc định localhost)
RABBITMQ_URL=amqp://localhost:5672
```

### 7.3 Hướng dẫn khởi chạy hệ thống
1. **Cài đặt các gói phụ thuộc**:
   ```bash
   npm install
   ```
2. **Khởi động máy chủ ứng dụng Next.js (Chế độ phát triển)**:
   ```bash
   npm run dev
   ```
   Hệ thống sẽ chạy tại địa chỉ: `http://localhost:3000`.
3. **Khởi động Order Worker xử lý đơn hàng**:
   *Yêu cầu môi trường đã cài đặt Node.js phiên bản 22.13 trở lên và RabbitMQ Server đang chạy.*
   ```bash
   npm run orders:worker
   ```
4. **Chạy bộ kiểm thử tự động kiểm tra tranh chấp đơn hàng**:
   ```bash
   node --test src/server/order-store.test.mjs
   ```

### 7.4 Kịch bản trình diễn (Demo Scenarios) theo 3 vai trò
Để phục vụ việc báo cáo và bảo vệ bài tập lớn trước hội đồng, trình tự demo được thiết kế liền mạch qua [demo-accounts.ts](file:///c:/Users/admin/Downloads/TMDT/src/data/demo-accounts.ts):

#### Bảng 7.2: Kịch bản các bước chạy Demo hoàn chỉnh
| Bước | Vai trò thao tác | Hành động thực hiện trên giao diện | Hiện tượng & Kết quả quan sát |
| :---: | :--- | :--- | :--- |
| **1** | Khách mua (`buyer@demo.local`) | Vào trang chủ, xem sản phẩm, chọn biến thể, bấm "Thêm vào giỏ" và tiến hành Checkout. | Đơn hàng xuất hiện trong lịch sử mua với trạng thái `PENDING`, tồn kho giảm tương ứng. |
| **2** | Khách mua | Vào chi tiết sản phẩm, viết đánh giá chứa từ ngữ tiêu cực/vi phạm chính sách. | Đánh giá được gửi đi nhưng chưa xuất hiện công khai trên trang sản phẩm do bị AI gắn cờ. |
| **3** | Người bán (`seller@demo.local`) | Đăng nhập Kênh Người bán, đăng sản phẩm mới hoặc sửa ảnh/mô tả sản phẩm hiện có. | Sản phẩm lưu thành công; bản sửa đổi nằm ở tab "Chờ duyệt", bản cũ vẫn hiển thị cho khách xem. |
| **4** | Quản trị viên (`admin@demo.local`) | Mở Cổng Quản trị, truy cập mục **"Kiểm duyệt nội dung"**. | Thấy rõ các đánh giá và sản phẩm bị AI gắn cờ đỏ kèm phân loại vi phạm; Admin bấm "Duyệt" hoặc "Từ chối". |
| **5** | Khách & Shop | Khách vào lại thấy đánh giá đã được hiển thị công khai; Người bán thấy sản phẩm đã lên sàn. | Chứng minh quy trình Human-in-the-loop hoạt động khép kín và chính xác. |

### 7.5 Biện pháp sao lưu và đảm bảo an toàn dữ liệu SQLite WAL
Mặc dù SQLite là hệ quản trị CSDL dạng tệp nhúng (embedded file), NextShop áp dụng các cơ chế tiêu chuẩn doanh nghiệp để bảo đảm an toàn dữ liệu:
* Kích hoạt chế độ ghi nhật ký trước `PRAGMA journal_mode = WAL;` (Write-Ahead Logging). Chế độ này cho phép các luồng đọc (Readers) và luồng ghi (Writers) hoạt động đồng thời mà không chặn lẫn nhau.
* Thiết lập `PRAGMA synchronous = NORMAL;` kết hợp `PRAGMA busy_timeout = 5000;` loại bỏ lỗi nghẽn I/O đĩa.
* Quy trình sao lưu nóng định kỳ (Hot Backup) sử dụng lệnh SQLite Online Backup API:
  ```bash
  sqlite3 .nextshop.sqlite ".backup 'backup_nextshop_$(date +%Y%m%d).sqlite'"
  ```
  Thao tác này tạo bản sao an toàn mà không cần tắt ứng dụng hay ngắt kết nối người dùng.

---

## CHƯƠNG 8: KIỂM THỬ VÀ ĐÁNH GIÁ HỆ THỐNG

### 8.1 Chiến lược kiểm thử phần mềm
Chiến lược kiểm thử của NextShop tập trung vào hai khu vực có rủi ro cao nhất:
1. **Kiểm thử khả năng xử lý tranh chấp đa luồng (Concurrency & Race Condition Testing)**: Sử dụng module `node:worker_threads` của Node.js để mô phỏng 2 hoặc nhiều tiến trình độc lập cùng lúc gửi yêu cầu trừ kho cho cùng 1 SKU duy nhất.
2. **Kiểm thử tính toàn vẹn từng phần (Partial Availability Testing)**: Kiểm thử trường hợp đơn hàng có nhiều mặt hàng (Line items), trong đó có 1 mặt hàng hết hàng thì hệ thống phải hủy toàn bộ đơn và không được trừ kho của các mặt hàng còn lại.

### 8.2 Kết quả kiểm thử tự động (Unit Test Execution)
Kết quả thực thi tự động từ bộ kiểm thử `src/server/order-store.test.mjs` ghi nhận:

#### Bảng 8.1: Báo cáo kết quả kiểm thử đơn vị tự động
| Tên ca kiểm thử | Mục đích kiểm tra | Kết quả mong đợi | Thực tế ghi nhận | Trạng thái |
| :--- | :--- | :--- | :--- | :---: |
| `two workers compete for the last unit` | 2 Worker threads cùng tranh chấp 1 sản phẩm cuối cùng; kiểm tra tính an toàn khi giao hàng, hủy đơn và giao lại. | Đúng 1 đơn đạt `PENDING`, 1 đơn nhận `OUT_OF_STOCK`. Tồn kho không âm, hủy đơn hoàn tồn chính xác. | Đạt tuyệt đối (Thời gian thực thi: 534.9ms). | **PASS** |
| `an unavailable line leaves rest intact` | Đơn hàng gồm 2 mặt hàng (SKU-1 còn hàng, SKU-2 hết hàng). | Đơn hàng nhận trạng thái `OUT_OF_STOCK`; SKU-1 không bị trừ kho giữ chỗ. | Tồn kho SKU-1 vẫn khả dụng nguyên vẹn (8.3ms). | **PASS** |

### 8.3 Kịch bản kiểm thử tích hợp toàn diện
* **Kiểm thử phân quyền RBAC**: Khách hàng `CUSTOMER` cố tình gọi API cập nhật trạng thái đơn hàng của Seller $\to$ Hệ thống chặn và ném ngoại lệ `Không tìm thấy đơn của gian hàng` hoặc từ chối truy cập.
* **Kiểm thử giới hạn tải kiểm duyệt**: Gửi tệp ảnh vượt quá 16MB hoặc tải lên 9 ảnh trong một yêu cầu $\to$ API trả về mã lỗi HTTP 413 hoặc HTTP 400 kèm thông báo rõ ràng cho người dùng.

### 8.4 Ma trận truy vết yêu cầu phần mềm (Requirements Traceability Matrix - RTM)

#### Bảng PL.1: Ma trận truy vết yêu cầu, tệp cài đặt và bằng chứng nghiệm thu
| Mã YC | Mô tả yêu cầu chức năng | Tệp mã nguồn cài đặt chính | Cơ sở dữ liệu liên quan | Bằng chứng kiểm thử / Nghiệm thu |
| :--- | :--- | :--- | :--- | :--- |
| **F01** | Xác thực & Địa chỉ mặc định | `AuthContext.tsx`, `LoginModal.tsx` | `users`, `shipping_addresses` | Ràng buộc `one_default_shipping_address` đảm bảo duy nhất 1 địa chỉ mặc định. |
| **F02** | Khám phá & Lọc sản phẩm | `page.tsx`, `ProductGrid.tsx` | `products`, `product_versions` | Tìm kiếm theo slug và hiển thị thẻ sản phẩm mượt mà. |
| **F03** | Giỏ hàng & Checkout | `CartView.tsx`, `BuyBox.tsx` | `order_requests` | Thêm giỏ hàng, chọn biến thể, tạo đơn trạng thái `QUEUED`. |
| **F04** | Theo dõi đơn & Đổi trả | `BuyerDashboard.tsx` | `order_requests`, `order_returns` | Giao diện hiển thị timeline đơn hàng; form tạo yêu cầu trả hàng. |
| **F05** | Đánh giá & AI quét review | `ProductDetailView.tsx`, `route.ts` | `reviews`, `moderation_cases` | Ràng buộc `UNIQUE(order_item_id)`; cờ AI chuyển bài vào danh sách chờ duyệt. |
| **F06** | Đăng ký gian hàng (KYC) | `BecomeSellerModal.tsx` | `shop_applications` | Chỉ mục `one_pending_shop_application` chặn đăng ký trùng lặp. |
| **F07** | Phê duyệt mở gian hàng | `AdminDashboard.tsx` | `shops`, `users` | Giao dịch nguyên tử nâng quyền `SELLER` và tạo bản ghi shop đồng thời. |
| **F08** | Phiên bản sản phẩm | `SellerDashboard.tsx` | `product_versions`, `product_images` | Khách xem bản cũ trong khi bản mới chờ duyệt; kích hoạt `SUPERSEDED` khi duyệt. |
| **F09** | Quản lý kho & Giữ chỗ | `order-store.mjs` | `inventory` | Giao dịch `BEGIN IMMEDIATE` kiểm soát `on_hand` và `reserved`. |
| **F10** | Chiến dịch khuyến mãi | `SellerDashboard.tsx` | `sale_campaigns`, `sale_campaign_skus` | Lưu trữ hệ số nhân nhu cầu phục vụ bài toán dự báo. |
| **F11** | Kiểm duyệt nội dung kép | `ModerationPanel.tsx`, `route.ts` | `moderation_cases` | Phối hợp AI quét tự động và Quản trị viên duyệt thủ công. |
| **F12** | Hỗ trợ ra quyết định tồn | Báo cáo tính toán trong Seller | `inventory`, `product_skus` | Bảng tính tự động cảnh báo nguy cơ thiếu hàng trước ngày Sale. |

### 8.5 Đánh giá ưu điểm, hạn chế và định hướng phát triển
* **Ưu điểm nổi bật**:
  * Giải quyết trọn vẹn bài toán khó nhất trong thương mại điện tử: Tranh chấp tồn kho tại thời điểm cao điểm nhờ kết hợp hài hòa giữa hàng đợi Message Queue và khóa giao dịch CSDL.
  * Thiết kế cơ chế phiên bản sản phẩm và kiểm duyệt nội dung theo mô hình Human-in-the-loop tiên tiến, bảo đảm an toàn thông tin sàn ở mức cao nhất.
  * Kiến trúc mã nguồn dạng module hóa sáng sủa, tách biệt rõ ràng giữa tầng hiển thị (Next.js App) và tầng xử lý nghiệp vụ nặng (Background Worker).
* **Hạn chế hiện tại**:
  * Hiện tại ứng dụng mới chạy trên một cơ sở dữ liệu SQLite cục bộ, phù hợp cho quy mô vừa và nhỏ; chưa hỗ trợ phân cụm CSDL phân tán trên nhiều máy chủ vật lý.
  * Thanh toán trực tuyến và tích hợp vận chuyển mới dừng lại ở mức mô phỏng trạng thái nghiệp vụ nội bộ, chưa kết nối trực tiếp cổng thanh toán bên thứ ba (VNPay, ZaloPay, MoMo).
* **Định hướng phát triển tiếp theo**:
  * Nâng cấp hệ quản trị CSDL sang PostgreSQL có cấu hình Connection Pooling (PgBouncer) để mở rộng quy mô phục vụ hàng trăm nghìn người dùng đồng thời.
  * Tích hợp Webhook kết nối trực tiếp với các đơn vị vận chuyển hàng đầu tại Việt Nam (Giao Hàng Tiết Kiệm - GHTK, Giao Hàng Nhanh - GHN) để tự động cập nhật mã vận đơn và vị trí bưu phẩm theo thời gian thực.
  * Ứng dụng Redis Cache để lưu bộ nhớ đệm cho trang chủ và các danh mục sản phẩm có tần suất truy vấn cao, giảm tải tối đa cho cơ sở dữ liệu trung tâm.

---

## KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

Sau quá trình nghiên cứu, thiết kế và phát triển, đề tài **"Hệ thống Thông tin Quản lý Đơn hàng và Tồn kho NextShop"** đã hoàn thành xuất sắc các mục tiêu đề ra ban đầu:
1. Xây dựng hoàn chỉnh một hệ thống thông tin quản lý sàn thương mại điện tử hiện đại, tích hợp chặt chẽ giữa 3 phân hệ Khách hàng, Người bán và Quản trị viên.
2. Kiểm chứng thành công cơ chế giải quyết tranh chấp tài nguyên bằng thực nghiệm khoa học, đảm bảo không bao giờ xảy ra hiện tượng bán vượt quá tồn kho (Zero Overselling Guarantee).
3. Ứng dụng thành công công nghệ Trí tuệ nhân tạo (AI Multimodal Moderation) vào quy trình quản trị vận hành thực tế, giải quyết hiệu quả bài toán an toàn thông tin và bảo vệ uy tín sàn thương mại điện tử.
4. Xây dựng được mô hình dữ liệu quan hệ chuẩn hóa cao với 15 thực thể nghiệp vụ, làm nền tảng vững chắc cho việc mở rộng quy mô và phát triển các tính năng phân tích dữ liệu nâng cao trong tương lai.

Đề tài là minh chứng rõ nét cho việc vận dụng nhuần nhuyễn các nguyên lý của học phần *Phát triển Hệ thống Thông tin Quản lý* vào một bài toán thực tiễn có tính thời sự và hàm lượng kỹ thuật cao.

---

## TÀI LIỆU THAM KHẢO

1. **Kenneth C. Laudon, Jane P. Laudon (2022)**, *Management Information Systems: Managing the Digital Firm (17th Edition)*, Pearson Education.
2. **Martin Fowler (2002)**, *Patterns of Enterprise Application Architecture*, Addison-Wesley Professional.
3. **Next.js Documentation (2026)**, *Building Applications with App Router, Server Actions, and React 19*, [https://nextjs.org/docs](https://nextjs.org/docs).
4. **RabbitMQ Documentation (2026)**, *RabbitMQ Tutorials and High-Concurrency Queue Design*, [https://www.rabbitmq.com/tutorials](https://www.rabbitmq.com/tutorials).
5. **SQLite Consortium (2026)**, *SQLite Write-Ahead Logging (WAL) and Concurrency Locking Mechanisms*, [https://www.sqlite.org/wal.html](https://www.sqlite.org/wal.html).
6. **OpenAI Platform Documentation (2026)**, *Omni-moderation Model Guidelines and Category Classifications*, [https://platform.openai.com/docs/guides/moderation](https://platform.openai.com/docs/guides/moderation).

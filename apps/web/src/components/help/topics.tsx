import type { ReactNode } from 'react';
import Link from 'next/link';
import { routes, type HelpTopic } from '@/components/marketplace/routes';

type Section = { heading: string; body: ReactNode };
export type HelpArticle = { title: string; summary: string; sections: Section[] };

const list = (...items: ReactNode[]) => <ul className="list-disc pl-5 space-y-1.5">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
const steps = (...items: ReactNode[]) => <ol className="list-decimal pl-5 space-y-1.5">{items.map((item, index) => <li key={index}>{item}</li>)}</ol>;
const link = (href: string, label: string) => <Link href={href} className="text-[#007185] font-semibold hover:underline">{label}</Link>;

// Nội dung trợ giúp: chỉ viết những gì hệ thống thực sự làm (phí giao, hạn giữ hàng, hoàn tiền...).
// Đổi quy tắc ở service nào thì sửa lại ở đây.
export const HELP_ARTICLES: Record<HelpTopic, HelpArticle> = {
  'dat-hang': {
    title: 'Hướng dẫn đặt hàng & thanh toán',
    summary: 'Các bước đặt hàng, hình thức thanh toán, dùng mã giảm giá và hủy đơn.',
    sections: [
      { heading: 'Đặt hàng', body: steps(
        'Mở sản phẩm, chọn phân loại (nếu có) và số lượng rồi bấm thêm vào giỏ.',
        <>Vào {link(routes.cart, 'giỏ hàng')}, kiểm tra lại sản phẩm và nhập mã giảm giá của gian hàng nếu có.</>,
        'Đăng nhập, chọn địa chỉ nhận hàng, cách giao và hình thức thanh toán rồi bấm đặt hàng.',
        'Giỏ có hàng của nhiều gian hàng thì hệ thống tách thành mỗi gian hàng một đơn.',
      ) },
      { heading: 'Hỏi gian hàng', body: <p>Bấm “Nhắn shop” ở trang sản phẩm, trang gian hàng hoặc trên đơn mua. Câu trả lời hiện ngay trong khung chat và trong {link(routes.buyer('chats'), 'tin nhắn của tôi')}.</p> },
      { heading: 'Hình thức thanh toán', body: list(
        <><strong>Thanh toán khi nhận hàng (COD):</strong> đơn được chuyển cho gian hàng xác nhận ngay.</>,
        <><strong>VietQR:</strong> quét mã bằng ứng dụng ngân hàng; đơn tự cập nhật khi tiền về.</>,
        <><strong>Thẻ:</strong> đang là cổng giả lập để thử nghiệm, không trừ tiền thật và không hỏi số thẻ.</>,
      ) },
      { heading: 'Hạn thanh toán của đơn trả trước', body: <p>Hàng được giữ 15 phút. Quá hạn mà chưa thanh toán, đơn tự hủy và hàng trở lại kho.</p> },
      { heading: 'Giá thay đổi lúc đặt', body: <p>Nếu người bán đổi giá hoặc flash sale vừa hết suất, hệ thống không tự đặt theo giá mới mà báo để bạn xem lại giỏ hàng.</p> },
      { heading: 'Theo dõi và hủy đơn', body: <p>Xem trạng thái trong {link(routes.buyer('orders'), 'đơn hàng của tôi')}. Đơn hủy được khi chưa thanh toán hoặc gian hàng chưa xác nhận. Đơn đã thanh toán bị hủy thì sàn hoàn lại toàn bộ số tiền; trạng thái hoàn tiền hiện ngay trên đơn.</p> },
    ],
  },
  'giao-hang': {
    title: 'Giao hàng & phí vận chuyển',
    summary: 'Các cách giao, phí giao và cách theo dõi đơn.',
    sections: [
      { heading: 'Cách giao', body: list(
        <><strong>Hỏa tốc:</strong> dự kiến giao trong 2 giờ.</>,
        <><strong>Tiêu chuẩn:</strong> dự kiến 2-4 ngày.</>,
      ) },
      { heading: 'Phí giao', body: <p>30.000₫ cho mỗi gian hàng trong giỏ. Mã miễn phí vận chuyển của gian hàng được trừ vào phí giao của đúng gian hàng đó.</p> },
      { heading: 'Theo dõi đơn', body: <p>Khi gian hàng xác nhận, giao hàng và hoàn tất, trạng thái được cập nhật trong {link(routes.buyer('orders'), 'đơn hàng của tôi')} và gửi vào mục thông báo. Đơn đã bàn giao có đơn vị vận chuyển, mã vận đơn để tra cứu và hành trình trong phần chi tiết.</p> },
      { heading: 'Nhận hàng', body: <p>Nhận và kiểm tra hàng xong, bấm “Đã nhận được hàng” trên đơn. Sau đó bạn vẫn gửi được yêu cầu trả hàng.</p> },
      { heading: 'Giao không thành công', body: <p>Gian hàng ghi lý do và liên hệ để giao lại. Không giao lại được thì hàng về gian hàng, đơn bị hủy; đơn đã thanh toán được hoàn toàn bộ số tiền.</p> },
    ],
  },
  'doi-tra': {
    title: 'Trả hàng & hoàn tiền',
    summary: 'Điều kiện trả hàng, cách gửi yêu cầu và cách tính tiền hoàn.',
    sections: [
      { heading: 'Điều kiện', body: list(
        'Đơn đã giao thành công.',
        'Mỗi đơn chỉ có một yêu cầu trả hàng đang xử lý. Yêu cầu bị từ chối thì bạn gửi lại được.',
      ) },
      { heading: 'Gửi yêu cầu', body: steps(
        <>Mở {link(routes.buyer('orders'), 'đơn hàng của tôi')} và chọn đơn đã giao.</>,
        'Bấm yêu cầu trả hàng, chọn sản phẩm, số lượng và lý do.',
        'Gian hàng xem xét và chấp nhận hoặc từ chối; kết quả hiện ngay trong đơn.',
      ) },
      { heading: 'Số tiền hoàn', body: <p>Bằng đơn giá lúc mua nhân với số lượng trả; đơn dùng mã giảm giá thì trừ phần giảm theo tỉ lệ tiền từng món. Phí giao hàng không nằm trong số tiền hoàn. Trạng thái hoàn tiền hiện ngay trên đơn.</p> },
      { heading: 'Nhận tiền hoàn', body: <p>Gian hàng duyệt trả hàng, hoặc đơn đã thanh toán bị hủy, thì NextShop tự hoàn tiền. Đơn VietQR và thẻ hoàn về nơi bạn đã thanh toán. Đơn trả tiền mặt hoàn vào tài khoản ngân hàng bạn thêm ở {link(routes.buyer('profile'), 'hồ sơ')}.</p> },
    ],
  },
  'ban-hang': {
    title: 'Hướng dẫn mở gian hàng',
    summary: 'Đăng ký bán hàng, đăng sản phẩm, quảng bá và nhận tiền.',
    sections: [
      { heading: 'Mở gian hàng', body: steps(
        <>Đăng nhập, vào {link(routes.seller(), 'kênh người bán')} và gửi hồ sơ mở gian hàng.</>,
        'Ban quản trị duyệt hồ sơ. Được duyệt thì tài khoản của bạn thành tài khoản người bán.',
      ) },
      { heading: 'Đăng sản phẩm', body: <p>Sản phẩm được kiểm tra từ khóa ngay khi đăng: không có vấn đề thì lên kệ luôn, bị gắn cờ thì chờ ban quản trị duyệt.</p> },
      { heading: 'Giao hàng', body: list(
        'Đóng gói xong, bấm “Bàn giao vận chuyển” rồi chọn đơn vị và nhập mã vận đơn, hoặc chọn shop tự giao.',
        'Khi hàng đang trên đường, bấm “Cập nhật hành trình” để người mua theo dõi.',
        'Giao không thành công và hàng đã về, bấm “Hàng đã về shop”: hàng được cộng lại vào kho, đơn bị hủy.',
      ) },
      { heading: 'Đánh giá', body: <p>Người mua đã nhận hàng có thể đánh giá kèm ảnh. Bạn trả lời ở mục “Đánh giá” trong {link(routes.seller(), 'kênh người bán')}; câu trả lời hiện công khai trên trang sản phẩm.</p> },
      { heading: 'Quảng bá', body: list(
        <><strong>Mã giảm giá:</strong> do gian hàng tự tạo và tự chịu phần giảm.</>,
        <><strong>Flash sale:</strong> đăng ký mức giảm 5-90% và số suất; chạy từ khi được duyệt đến khi hết suất hoặc bị dừng.</>,
        <><strong>Đẩy sản phẩm:</strong> gắn nhãn “Tài trợ”, hiện chưa thu phí.</>,
      ) },
      { heading: 'Phí sàn và nhận tiền', body: <p>Phí sàn mặc định 8% tiền hàng, chốt tại thời điểm đặt. Doanh thu được giữ 7 ngày sau khi giao rồi mới chi trả. Hàng bị trả thì phí sàn của phần đó cũng được hoàn lại.</p> },
    ],
  },
  'quy-che': {
    title: 'Quy chế hoạt động sàn',
    summary: 'Trách nhiệm của người mua, người bán và của sàn.',
    sections: [
      { heading: 'Phạm vi', body: <p>NextShop là sàn cho nhiều gian hàng cùng bán. Bên bán hàng trong mỗi đơn là gian hàng ghi trên đơn. Đây là dự án thử nghiệm, chưa phải sàn thương mại điện tử đã đăng ký hoạt động.</p> },
      { heading: 'Người mua', body: list(
        'Cung cấp đúng địa chỉ và số điện thoại nhận hàng.',
        'Chỉ đánh giá sản phẩm đã mua; đánh giá có nội dung bị gắn cờ sẽ chờ kiểm duyệt.',
      ) },
      { heading: 'Người bán', body: list(
        'Mô tả đúng sản phẩm, giá và số lượng còn lại.',
        'Không bán hàng cấm, hàng giả. Sản phẩm vi phạm bị gỡ khỏi sàn.',
        <>Chịu phí sàn và xử lý trả hàng theo {link(routes.help('doi-tra'), 'chính sách trả hàng')}.</>,
      ) },
      { heading: 'Sàn', body: list(
        'Kiểm duyệt sản phẩm và đánh giá bằng bộ lọc từ khóa kết hợp AI, quyết định cuối cùng thuộc ban quản trị.',
        'Giữ doanh thu 7 ngày trước khi chi trả để xử lý các yêu cầu trả hàng.',
        'Hỗ trợ qua khung chat ở góc màn hình. Nội dung chat giữa người mua và gian hàng chỉ hai bên xem được.',
      ) },
      { heading: 'Dữ liệu cá nhân', body: <p>Tên, số điện thoại và địa chỉ trên đơn được chia sẻ với gian hàng bán đơn đó để giao hàng. Mật khẩu được lưu dạng băm, sàn không đọc được.</p> },
    ],
  },
};

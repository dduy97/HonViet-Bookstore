import { Link } from 'react-router-dom';
import { Empty } from '../components/ui';
export default function NotFound() {
  return (
    <div className="container commerce-page">
      <Empty
        title="Trang sách này chưa được viết."
        description="Đường dẫn bạn mở không tồn tại hoặc đã được thay đổi."
      >
        <Link className="button primary" to="/">
          Về trang chủ
        </Link>
      </Empty>
    </div>
  );
}

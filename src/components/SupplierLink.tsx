import { Link } from 'react-router-dom';

export default function SupplierLink({ name }: { name: string }) {
  const supplier = name.trim();
  return (
    <Link className="detail-link" to={`/sach?${new URLSearchParams({ supplier })}`}>
      {supplier}
    </Link>
  );
}

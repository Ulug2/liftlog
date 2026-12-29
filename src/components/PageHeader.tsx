import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

export function PageHeader({ title, subtitle, back = false, children }: { title: ReactNode; subtitle?: ReactNode; back?: boolean; children?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <header className="page-header">
      {back && (
        <button className="back-btn" onClick={() => navigate(-1)}>
          <ChevronLeft size={22} /> Back
        </button>
      )}
      <div className="page-header__row">
        <div className="page-header__text">
          <h1 className="page-title">{title}</h1>
          {subtitle && <div className="page-subtitle">{subtitle}</div>}
        </div>
        {children}
      </div>
    </header>
  );
}

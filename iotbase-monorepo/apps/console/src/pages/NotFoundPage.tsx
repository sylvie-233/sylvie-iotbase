import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="data-num text-[40px] font-medium text-mist-300">404</div>
      <p className="mt-2 text-[14px] font-medium text-ink-900">页面不存在</p>
      <p className="mt-1 text-[13px] text-slate-600">链接可能已失效，或该模块还未开放。</p>
      <Link to="/" className="btn btn-ghost mt-5">
        返回平台概览
      </Link>
    </div>
  );
}

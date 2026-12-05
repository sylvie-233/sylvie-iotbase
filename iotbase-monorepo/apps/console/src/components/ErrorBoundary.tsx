import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

/** 控制台全局错误兜底：避免单个页面异常导致整页白屏 */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ui] 未捕获的渲染异常', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full items-center justify-center bg-mist-50 px-6">
        <div className="w-full max-w-[420px] rounded-sm border border-mist-200 bg-white p-6 shadow-[0_16px_48px_rgba(7,21,33,0.08)]">
          <div className="font-mono text-[11px] uppercase tracking-widest text-coral-600">
            render error
          </div>
          <h1 className="mt-2 text-[16px] font-semibold text-ink-900">页面渲染出错了</h1>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
            可以刷新页面重试；如果问题持续出现，请把控制台报错信息反馈给管理员。
          </p>
          <pre className="mt-3 max-h-[120px] overflow-auto rounded-xs bg-mist-50 p-2.5 font-mono text-[11px] text-slate-600">
            {this.state.error.message}
          </pre>
          <div className="mt-4 flex items-center gap-2">
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              刷新页面
            </button>
            <a className="btn btn-ghost" href="/">
              返回首页
            </a>
          </div>
        </div>
      </div>
    );
  }
}

import { Component, ErrorInfo, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || String(error) };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled by darkroom fallback screen
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0B0B0D] p-8 text-center text-[#F5F5F7]">
          <div className="max-w-md rounded-2xl border border-white/[0.1] bg-[#18181C] p-6 shadow-2xl">
            <h2 className="text-[16px] font-semibold">暗房界面遇到意外异常</h2>
            <p className="mt-2 text-[12px] leading-relaxed text-[#8E8E93]">
              你的胶片原片与选片记录均已安全保存在本地数据库中，不会丢失。
            </p>
            <div className="mt-3 rounded-lg bg-black/40 p-2.5 font-mono text-[11px] text-[#FF6961] break-all">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-full bg-[#0A84FF] px-5 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-[#0A84FF]/90"
            >
              重新加载 Flimini
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

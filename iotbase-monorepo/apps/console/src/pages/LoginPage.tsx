import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Radio, ShieldCheck, Waves } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuthStore, type AuthUser } from '@/stores/auth';
import { BrandMark } from '@/components/layout/BrandMark';
import { useBranding } from '@/hooks/useBranding';

interface LoginResult {
  token: string;
  user: AuthUser;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const branding = useBranding();
  const token = useAuthStore((state) => state.token);
  const setSession = useAuthStore((state) => state.setSession);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const from = (location.state as { from?: string } | null)?.from ?? '/';

  useEffect(() => {
    if (token) navigate(from, { replace: true });
  }, [token, from, navigate]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await apiRequest<LoginResult>('/auth/login', {
        method: 'POST',
        body: { username: username.trim(), password },
      });
      setSession(result.token, result.user);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex h-full bg-mist-50">
      <section className="sidebar-grid relative hidden w-[46%] max-w-[640px] flex-col justify-between overflow-hidden bg-ink-950 px-12 py-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <BrandMark size={30} />
          <div className="leading-none">
            <div className="text-[15px] font-semibold tracking-tight">{branding.shortName}</div>
            <div className="mt-1 text-[11px] tracking-wide text-white/45">{branding.tagline}</div>
          </div>
        </div>

        <div className="max-w-sm">
          <h1 className="text-[30px] leading-[1.35] font-semibold tracking-tight">
            让每一台设备
            <br />
            都有清晰的数字身份
          </h1>
          <p className="mt-4 text-[13px] leading-relaxed text-white/50">
            从 MQTT 接入、物模型定义到时序数据与规则告警，一套底座支撑设备全生命周期。
          </p>
          <ul className="mt-8 space-y-3 text-[12px] text-white/60">
            <li className="flex items-center gap-2.5">
              <ShieldCheck size={14} className="text-teal-500" />
              一机一密认证，EMQX 回调校验
            </li>
            <li className="flex items-center gap-2.5">
              <Waves size={14} className="text-teal-500" />
              物模型统一数据契约
            </li>
            <li className="flex items-center gap-2.5">
              <Radio size={14} className="text-teal-500" />
              TDengine 时序存储与聚合查询
            </li>
          </ul>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.06] pt-4">
          <span className="font-mono text-[11px] text-white/30">MQTT {branding.broker}</span>
          <span className="font-mono text-[11px] text-white/30">v0.1.0</span>
        </div>
      </section>

      <section className="flex flex-1 items-center justify-center px-6">
        <div className="w-full max-w-[340px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandMark size={28} />
            <span className="text-[15px] font-semibold tracking-tight text-ink-900">
              {branding.shortName}
            </span>
          </div>

          <h2 className="text-[20px] font-semibold tracking-tight text-ink-900">登录控制台</h2>
          <p className="mt-1.5 text-[13px] text-slate-600">使用平台账号进入设备管理控制台</p>
          {branding.loginNotice && (
            <div className="mt-3 rounded-xs border border-amber-100 bg-amber-100/40 px-3 py-2 text-[12px] leading-relaxed text-amber-600">
              {branding.loginNotice}
            </div>
          )}

          <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="label" htmlFor="username">
                用户名
              </label>
              <input
                id="username"
                className="input h-9"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                placeholder="admin"
                autoFocus
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="password">
                密码
              </label>
              <div className="relative">
                <input
                  id="password"
                  className="input h-9 pr-9"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  placeholder="请输入登录密码"
                  required
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xs p-1 text-slate-400 hover:text-slate-600"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary h-9 w-full disabled:cursor-not-allowed disabled:opacity-60"
              disabled={submitting}
            >
              {submitting ? '正在登录…' : '登录'}
            </button>
          </form>

          <p className="mt-6 text-[11px] leading-relaxed text-slate-400">
            首次部署使用初始化管理员账号登录，可在「用户管理」中创建团队成员并按角色分配权限。
          </p>
        </div>
      </section>
    </div>
  );
}

window.__ModuleLoader__.load({
  id: 'dsh-qwen-voucher',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;

    const name = 'qwen-voucher';
    const NS = 'qwen-voucher';
    const STATE_URL = '/qwen-voucher/state';
    const REFRESH_URL = '/qwen-voucher/refresh';
    const POLL_MS = 10_000;
    const BOOT_REFRESH_GAP_MS = 15_000;
    const STYLE_ID = 'qwen-voucher-runtime-style';

    const zh = {
      title: '千问代金券',
      loading: '正在读取代金券余额…',
      unavailable: '余额暂不可用',
      refreshTitle: '立即刷新千问代金券余额',
      statusActive: '可用',
      expand: '详情',
      collapse: '收起',
      detailsTitle: '代金券详情',
      count: '{n} 张可用',
      none: '暂无可用代金券',
      balance: '余额',
      faceValue: '面额',
      validUntil: '有效期至',
      updatedAt: '更新于 {time}',
      autoRefresh: '每 {seconds} 秒自动刷新',
      empty: '当前没有可用的代金券',
      errorTitle: '读取失败',
      authHint: '千问登录已过期或尚未授权：插件会自动打开浏览器请求续期，也可点击刷新重试；首次使用请在终端运行 qianwen auth login。',
      cliHint: '未找到本机的千问 CLI：请在终端执行 npm i -g @qianwenai/qianwen-cli，确认 qianwen 命令可用后点击刷新。',
      cliUpdateHint: '本机的千问 CLI 版本过旧：请在终端执行 npm i -g @qianwenai/qianwen-cli@latest 升级后点击刷新。',
      genericHint: '可点击刷新按钮重试。',
      staleNote: '当前显示的是上一次成功读取的数据',
    };
    const en = {
      title: 'Qwen vouchers',
      loading: 'Reading voucher balance…',
      unavailable: 'Balance unavailable',
      refreshTitle: 'Refresh Qwen voucher balance now',
      statusActive: 'Active',
      expand: 'Details',
      collapse: 'Hide',
      detailsTitle: 'Voucher details',
      count: '{n} available',
      none: 'No vouchers available',
      balance: 'Balance',
      faceValue: 'Face value',
      validUntil: 'Valid until',
      updatedAt: 'Updated {time}',
      autoRefresh: 'Auto refresh every {seconds}s',
      empty: 'No available vouchers',
      errorTitle: 'Read failed',
      authHint: 'Qianwen authorization has expired or is missing. The plugin automatically opens your browser to renew it; click refresh to retry. For first-time setup, run `qianwen auth login` in a terminal.',
      cliHint: 'The local Qwen CLI was not found. Run `npm i -g @qianwenai/qianwen-cli` in a terminal, check that `qianwen` runs, then refresh.',
      cliUpdateHint: 'The local Qwen CLI is too old. Run `npm i -g @qianwenai/qianwen-cli@latest` in a terminal, then refresh.',
      genericHint: 'Click the refresh button to retry.',
      staleNote: 'Showing the last successful reading',
    };

    let translate = (key) => en[key] ?? key;
    let styleInjected = false;
    let lastBootRefreshAt = 0;

    function tf(key, vars) {
      let text = translate(key);
      if (vars) {
        for (const keyName of Object.keys(vars)) text = text.split('{' + keyName + '}').join(String(vars[keyName]));
      }
      return text;
    }

    function messageOf(error) {
      return String(error?.message || error || 'network error');
    }

    function currencySymbol(currency) {
      const code = String(currency || 'CNY').toUpperCase();
      if (code === 'CNY' || code === 'RMB') return '¥';
      if (code === 'USD') return '$';
      if (code === 'EUR') return '€';
      return code + ' ';
    }

    function groupInteger(text) {
      return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function splitAmount(value) {
      const text = String(value ?? '').trim();
      if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
      const negative = text.startsWith('-');
      const body = negative ? text.slice(1) : text;
      const [intPart, fracPart = ''] = body.split('.');
      return { negative, intPart, fracPart };
    }

    function compactMoney(value, currency) {
      const parts = splitAmount(value);
      if (!parts) return value == null || value === '' ? '—' : String(value);
      const frac = parts.fracPart.slice(0, 4).replace(/0+$/, '');
      return `${currencySymbol(currency)}${parts.negative ? '-' : ''}${groupInteger(parts.intPart)}${frac ? '.' + frac : ''}`;
    }

    function fullMoney(value, currency) {
      const parts = splitAmount(value);
      if (!parts) return value == null || value === '' ? '—' : String(value);
      return `${currencySymbol(currency)}${parts.negative ? '-' : ''}${groupInteger(parts.intPart)}${parts.fracPart ? '.' + parts.fracPart : ''}`;
    }

    function displayEnd(raw, iso) {
      if (typeof raw === 'string' && raw.trim()) {
        let text = raw.trim().replace('T', ' ').replace(/Z$/, '');
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(text)) text += ':00';
        return text;
      }
      const date = iso ? new Date(iso) : null;
      if (!date || Number.isNaN(date.getTime())) return '—';
      try {
        return new Intl.DateTimeFormat('zh-CN', {
          timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        }).format(date);
      } catch {
        return date.toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');
      }
    }

    function clock(iso) {
      const date = iso ? new Date(iso) : null;
      if (!date || Number.isNaN(date.getTime())) return '—';
      try {
        return date.toLocaleTimeString(undefined, { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
      } catch {
        return date.toTimeString().slice(0, 8);
      }
    }

    const RUNTIME_CSS = `
@keyframes qwen-voucher-spin { to { transform: rotate(360deg); } }
.qwen-voucher-dock { display: flex; justify-content: center; width: 100%; box-sizing: border-box; padding: 6px 12px 2px; }
.qwen-voucher-inner { width: 100%; max-width: 560px; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.qwen-voucher-pill { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; min-width: 0; box-sizing: border-box; padding: 4px 6px 4px 10px; border-radius: 14px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary, #1f2328); font-size: 12px; line-height: 1.5; }
.qwen-voucher-amount { font-variant-numeric: tabular-nums; font-weight: 600; letter-spacing: .1px; }
.qwen-voucher-muted { color: var(--dsw-alias-label-secondary, #6b7280); }
.qwen-voucher-spacer { flex: 1 1 0; min-width: 0; }
.qwen-voucher-btn { display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary, #6b7280); font: inherit; font-size: 12px; line-height: 1.4; cursor: pointer; }
.qwen-voucher-btn:hover { background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.14)); color: var(--dsw-alias-label-primary, #1f2328); }
.qwen-voucher-btn:focus-visible { outline: 2px solid var(--dc-focus, var(--dsw-alias-brand-primary, #4d6bfe)); outline-offset: 1px; }
.qwen-voucher-btn:disabled { opacity: .55; cursor: default; }
.qwen-voucher-iconbtn { padding: 3px 4px; border-radius: 999px; }
.qwen-voucher-spin { animation: qwen-voucher-spin .9s linear infinite; transform-origin: 50% 50%; }
.qwen-voucher-error { padding: 0 6px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-state-error-primary, #d64545); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qwen-voucher-card { display: flex; flex-direction: column; gap: 8px; box-sizing: border-box; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary, #1f2328); font-size: 12px; line-height: 1.5; }
.qwen-voucher-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; min-width: 0; }
.qwen-voucher-grid { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 2px 12px; align-items: baseline; }
.qwen-voucher-grid > * { min-width: 0; overflow-wrap: anywhere; }
.qwen-voucher-box { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--dsw-alias-state-error-primary, #d64545); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.12)); }
.qwen-voucher-err { color: var(--dsw-alias-state-error-primary, #d64545); }
.qwen-voucher-warn { color: var(--dsw-alias-state-warn-primary, #d97706); }
.qwen-voucher-ok { color: var(--dsw-alias-state-success-primary, #22a06b); }
.qwen-voucher-badge { display: inline-flex; align-items: center; padding: 0 6px; border-radius: 999px; border: 1px solid currentColor; font-size: 11px; line-height: 16px; }
.qwen-voucher-sep { padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.22)); }
@media (max-width: 420px) { .qwen-voucher-dock { padding: 6px 8px 2px; } .qwen-voucher-pill { font-size: 11.5px; } }
@media (prefers-reduced-motion: reduce) { .qwen-voucher-spin { animation: none; } }
`;

    function useRuntimeStyle() {
      useEffect(() => {
        if (styleInjected || typeof document === 'undefined') return;
        if (!document.getElementById(STYLE_ID)) {
          const el = document.createElement('style');
          el.id = STYLE_ID;
          el.textContent = RUNTIME_CSS;
          document.head.appendChild(el);
        }
        styleInjected = true;
      }, []);
    }

    function TicketIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size || 14, height: size || 14,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        style: { display: 'block', flex: '0 0 auto' },
      },
        h('path', { d: 'M3.5 7.5V5.8C3.5 5.1 4.1 4.5 4.8 4.5H19.2C19.9 4.5 20.5 5.1 20.5 5.8V7.5A2.5 2.5 0 0 0 20.5 12.5V18.2C20.5 18.9 19.9 19.5 19.2 19.5H4.8C4.1 19.5 3.5 18.9 3.5 18.2V12.5A2.5 2.5 0 0 0 3.5 7.5Z' }),
        h('path', { d: 'M15.2 6.2V17.8', strokeDasharray: '1.6 2.2' }),
      );
    }

    function RefreshIcon({ spinning }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: 13, height: 13, fill: 'none', stroke: 'currentColor',
        strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        className: spinning ? 'qwen-voucher-spin' : undefined,
        style: { display: 'block' },
      },
        h('path', { d: 'M20 11.5a8 8 0 1 1-2.6-5.9' }),
        h('path', { d: 'M20 4.5v4.8h-4.8' }),
      );
    }

    function Chevron({ up }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: 11, height: 11, fill: 'none', stroke: 'currentColor',
        strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        style: { display: 'block', transform: up ? 'rotate(180deg)' : undefined },
      }, h('path', { d: 'm6 9 6 6 6-6' }));
    }

    function VoucherDock() {
      useRuntimeStyle();
      const [snap, setSnap] = useState(null);
      const [open, setOpen] = useState(false);
      const [refreshing, setRefreshing] = useState(false);
      const [clientError, setClientError] = useState(null);
      const alive = useRef(false);

      const readState = useCallback(async () => {
        try {
          const res = await fetch(STATE_URL, { cache: 'no-store', credentials: 'same-origin' });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const data = await res.json();
          if (alive.current) {
            setSnap(data);
            setClientError(null);
          }
          return data;
        } catch (error) {
          if (alive.current) setClientError(messageOf(error));
          return null;
        }
      }, []);

      const refresh = useCallback(async () => {
        setRefreshing(true);
        try {
          const res = await fetch(REFRESH_URL, { method: 'POST', cache: 'no-store', credentials: 'same-origin' });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const data = await res.json();
          if (alive.current) {
            setSnap(data);
            setClientError(null);
          }
        } catch (error) {
          if (alive.current) setClientError(messageOf(error));
        } finally {
          if (alive.current) setRefreshing(false);
        }
      }, []);

      useEffect(() => {
        alive.current = true;
        (async () => {
          const data = await readState();
          const now = Date.now();
          const intervalMs = (Number(data?.refreshIntervalSeconds) || 60) * 1000;
          const stale = !data || typeof data.checkedAt !== 'number' || now - data.checkedAt > Math.max(intervalMs * 2, 45_000);
          if (stale && now - lastBootRefreshAt > BOOT_REFRESH_GAP_MS) {
            lastBootRefreshAt = now;
            void refresh();
          }
        })();
        const timer = setInterval(() => { if (!document.hidden) void readState(); }, POLL_MS);
        const onVisible = () => { if (!document.hidden) void readState(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
          alive.current = false;
          clearInterval(timer);
          document.removeEventListener('visibilitychange', onVisible);
        };
      }, [readState, refresh]);

      const coupons = Array.isArray(snap?.coupons) ? snap.coupons : [];
      const currency = coupons[0]?.currency || 'CNY';
      const total = snap?.totalRemain ?? null;
      const busy = refreshing || Boolean(snap?.busy);
      const serverError = snap?.error && typeof snap.error === 'object' ? snap.error : null;
      const hasError = Boolean(serverError || clientError);
      const hasCoupons = coupons.length > 0 && total != null;

      let amountText;
      let amountColor;
      const mutedColor = 'var(--dsw-alias-label-secondary, #6b7280)';
      const errColor = 'var(--dsw-alias-state-error-primary, #d64545)';
      const warnColor = 'var(--dsw-alias-state-warn-primary, #d97706)';
      const okColor = 'var(--dsw-alias-state-success-primary, #22a06b)';
      if (hasCoupons) {
        amountText = compactMoney(total, currency);
        amountColor = hasError ? warnColor : undefined;
      } else if (!snap && !clientError) {
        amountText = '…';
        amountColor = mutedColor;
      } else if (hasError) {
        amountText = tf('unavailable');
        amountColor = errColor;
      } else {
        amountText = '—';
        amountColor = mutedColor;
      }

      const tooltip = hasCoupons ? fullMoney(total, currency) : undefined;
      const errorText = (() => {
        if (!hasError) return null;
        if (serverError) {
          const code = String(serverError.code || '').toUpperCase();
          const message = String(serverError.message || '');
          if (code === 'AUTH_REQUIRED' || snap?.auth?.authenticated === false) return tf('authHint');
          if (code === 'CLI_NOT_FOUND' || code === 'SPAWN_FAILED') return tf('cliHint');
          if (/unknown command|unknown option|invalid command/i.test(message)) return tf('cliUpdateHint');
          return tf('errorTitle') + ': ' + (message || serverError.code || '');
        }
        return tf('errorTitle') + ': ' + clientError;
      })();

      function statusBadge(coupon) {
        const active = coupon.status === 'active' || coupon.rawStatus === 'AVAILABLE';
        const label = active ? tf('statusActive') : (coupon.rawStatus || coupon.status || '—');
        return h('span', { className: 'qwen-voucher-badge ' + (active ? 'qwen-voucher-ok' : 'qwen-voucher-warn') }, label);
      }

      function couponCard(coupon, index) {
        return h('div', {
          key: coupon.couponNo || String(index),
          className: index > 0 ? 'qwen-voucher-sep' : undefined,
          style: { display: 'flex', flexDirection: 'column', gap: 6 },
        },
          h('div', { className: 'qwen-voucher-row' },
            h('span', { style: { fontWeight: 600 } }, tf('title')),
            statusBadge(coupon),
            h('span', { className: 'qwen-voucher-spacer' }),
            coupon.couponNo ? h('span', { className: 'qwen-voucher-muted', title: coupon.couponNo }, '#' + coupon.couponNo) : null,
          ),
          h('div', { className: 'qwen-voucher-grid' },
            h('span', { className: 'qwen-voucher-muted' }, tf('balance')),
            h('span', { className: 'qwen-voucher-amount', title: fullMoney(coupon.remainAmount, coupon.currency) }, fullMoney(coupon.remainAmount, coupon.currency)),
            h('span', { className: 'qwen-voucher-muted' }, tf('faceValue')),
            h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, fullMoney(coupon.amount, coupon.currency)),
            h('span', { className: 'qwen-voucher-muted' }, tf('validUntil')),
            h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, displayEnd(coupon.rawEndTime, coupon.endTime)),
          ),
        );
      }

      function errorBox() {
        const code = String(serverError?.code || 'REQUEST_FAILED').toUpperCase();
        const message = serverError?.message || clientError || '';
        const hint = code === 'AUTH_REQUIRED' || snap?.auth?.authenticated === false ? tf('authHint')
          : code === 'CLI_NOT_FOUND' || code === 'SPAWN_FAILED' ? tf('cliHint')
          : /unknown command|unknown option|invalid command/i.test(message) ? tf('cliUpdateHint')
          : tf('genericHint');
        return h('div', { className: 'qwen-voucher-box' },
          h('div', { style: { fontWeight: 600 }, className: 'qwen-voucher-err' }, tf('errorTitle')),
          message ? h('div', { style: { overflowWrap: 'anywhere' } }, message) : null,
          h('div', { className: 'qwen-voucher-muted' }, hint),
        );
      }

      function footer() {
        const parts = [];
        if (snap.fetchedAt) parts.push(tf('updatedAt', { time: clock(snap.fetchedAt) }));
        if (typeof snap.refreshIntervalSeconds === 'number') parts.push(tf('autoRefresh', { seconds: snap.refreshIntervalSeconds }));
        return h('div', { className: 'qwen-voucher-row qwen-voucher-muted', style: { fontSize: 11 } },
          parts.length ? h('span', null, parts.join(' · ')) : null,
          snap.ok || !snap.fetchedAt ? null : h('span', { className: 'qwen-voucher-warn' }, tf('staleNote')),
        );
      }

      function detailPanel() {
        const children = [];
        if (hasError) children.push(errorBox());
        if (!snap) children.push(h('div', { className: 'qwen-voucher-muted' }, tf('loading')));
        else if (coupons.length === 0 && snap.ok) children.push(h('div', { className: 'qwen-voucher-muted' }, tf('empty')));
        if (coupons.length > 0) children.push(...coupons.map(couponCard));
        if (snap) children.push(footer());
        return h('div', { className: 'qwen-voucher-card', role: 'region', 'aria-label': tf('detailsTitle') }, children);
      }

      return h('div', { className: 'qwen-voucher-dock' },
        h('div', { className: 'qwen-voucher-inner' },
          h('div', { className: 'qwen-voucher-pill' },
            h('span', { style: { display: 'inline-flex', color: 'var(--dsw-alias-brand-primary, #4d6bfe)' } }, h(TicketIcon, { size: 14 })),
            h('span', { className: 'qwen-voucher-muted' }, tf('title')),
            h('span', { className: 'qwen-voucher-amount', style: { color: amountColor }, title: tooltip }, amountText),
            !snap && !hasError ? h('span', { className: 'qwen-voucher-muted' }, tf('loading')) : null,
            hasCoupons ? h('span', { className: 'qwen-voucher-muted' }, tf('count', { n: coupons.length })) : null,
            snap && snap.ok && !hasError && coupons.length === 0 ? h('span', { className: 'qwen-voucher-muted' }, tf('none')) : null,
            h('span', { className: 'qwen-voucher-spacer' }),
            snap?.fetchedAt ? h('span', { className: 'qwen-voucher-muted', style: { whiteSpace: 'nowrap' } }, tf('updatedAt', { time: clock(snap.fetchedAt) })) : null,
            h('button', {
              type: 'button', className: 'qwen-voucher-btn qwen-voucher-iconbtn', onClick: refresh, disabled: busy,
              title: tf('refreshTitle'), 'aria-label': tf('refreshTitle'), 'aria-busy': refreshing ? 'true' : undefined,
            }, h(RefreshIcon, { spinning: busy })),
            h('button', {
              type: 'button', className: 'qwen-voucher-btn', onClick: () => setOpen((value) => !value),
              'aria-expanded': open ? 'true' : 'false',
            }, open ? tf('collapse') : tf('expand'), h(Chevron, { up: open })),
          ),
          errorText ? h('div', { className: 'qwen-voucher-error', title: errorText }, errorText) : null,
          open ? detailPanel() : null,
        ),
      );
    }

    return {
      name,
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'qwen-voucher: dictionaries');
        translate = ctx.locale.bind(NS);
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'qwen-voucher',
          order: 4,
          label: () => tf('title'),
        }, VoucherDock));
      },
    };
  },
});

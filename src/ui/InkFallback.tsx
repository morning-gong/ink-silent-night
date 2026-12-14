import type { ResolvedTheme } from '../core/types'

interface InkFallbackProps {
  reason: string
  theme?: ResolvedTheme
  onRetry: () => void
}

/**
 * WebGL 不可用时的静态水墨画卷。
 * 适配昼 / 夜双主题：昼为浅宣墨树，夜为深夜墨蓝银雪淡金树。
 */
export default function InkFallback({ reason, theme = 'day', onRetry }: InkFallbackProps) {
  const night = theme === 'night'
  const skyTop = night ? '#152033' : '#fbf7ed'
  const skyMid = night ? '#0f1726' : '#f2ecdf'
  const skyBot = night ? '#090e18' : '#e7deca'
  const haloColor = night ? '#e6c98f' : '#fffaf0'
  const haloOpacity = night ? 0.14 : 0.85
  const mountainFar = night ? '#27354d' : '#8e887c'
  const mountainMid = night ? '#1d293d' : '#5f594e'
  const mountainNear = night ? '#141d2e' : '#36322a'
  const treeTop = night ? '#cfd8e3' : '#3a352d'
  const treeMid = night ? '#94a6be' : '#211e1a'
  const treeBot = night ? '#596b85' : '#15130f'
  const branchStroke = night ? '#eef2f7' : '#0d0b09'
  const dotFill = night ? '#dce6f2' : '#171411'
  const goldFill = night ? '#f5dfb0' : '#a9853c'
  const snowFill = night ? '#eef2f7' : '#6f685d'

  return (
    <div className="scene-fallback" data-theme={theme} role="img" aria-label="静态水墨圣诞树画卷">
      <svg className="fallback-art" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <defs>
          <linearGradient id="fallback-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={skyTop} />
            <stop offset="0.62" stopColor={skyMid} />
            <stop offset="1" stopColor={skyBot} />
          </linearGradient>
          <radialGradient id="fallback-halo" cx="0.5" cy="0.42" r="0.55">
            <stop offset="0" stopColor={haloColor} stopOpacity={haloOpacity} />
            <stop offset="1" stopColor={haloColor} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="fallback-tree" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={treeTop} />
            <stop offset="0.45" stopColor={treeMid} />
            <stop offset="1" stopColor={treeBot} />
          </linearGradient>
          <filter id="fallback-rough" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.021 0.045" numOctaves="4" seed="17" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="11" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id="fallback-wash" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="16" />
          </filter>
        </defs>

        <rect width="1200" height="800" fill="url(#fallback-sky)" />
        <ellipse cx="600" cy="360" rx="420" ry="330" fill="url(#fallback-halo)" />

        <g opacity={night ? 0.48 : 0.55} filter="url(#fallback-rough)">
          <path
            d="M-40 635 C90 565 160 590 238 520 C308 456 350 470 408 498 C482 410 548 430 606 470 C690 380 768 398 834 470 C918 420 1010 452 1082 502 C1138 540 1192 530 1250 500 L1250 840 L-40 840 Z"
            fill={mountainFar}
            opacity="0.28"
          />
          <path
            d="M-20 690 C96 632 168 666 252 608 C328 556 400 574 470 612 C550 546 618 560 690 610 C776 552 864 568 936 618 C1024 586 1120 610 1220 662 L1220 840 L-20 840 Z"
            fill={mountainMid}
            opacity="0.26"
          />
          <path
            d="M120 720 C196 678 252 688 322 650 C392 612 438 630 498 666 C552 704 604 684 650 652 C720 610 774 630 828 670 C892 716 960 706 1088 740 L1088 840 L120 840 Z"
            fill={mountainNear}
            opacity="0.24"
          />
        </g>

        <g opacity="0.5" filter="url(#fallback-wash)">
          <ellipse cx="598" cy="676" rx="235" ry="32" fill={night ? '#050810' : '#29251f'} opacity="0.32" />
          <ellipse cx="590" cy="690" rx="330" ry="42" fill={night ? '#1a2538' : '#4e4639'} opacity="0.16" />
        </g>

        <g filter="url(#fallback-rough)">
          <path d="M588 650 L588 478 L612 478 L612 650 Z" fill={treeBot} opacity="0.82" />
          <path
            d="M600 130 C626 188 640 238 662 280 L716 334 L682 338 L780 430 L744 436 L842 538 L796 544 L884 628 L318 628 L398 544 L352 538 L450 436 L414 430 L512 338 L478 334 L538 280 C560 238 574 188 600 130 Z"
            fill="url(#fallback-tree)"
            opacity="0.93"
          />
          <path
            d="M600 198 C576 274 548 334 502 398 C438 484 376 540 320 584"
            fill="none"
            stroke={branchStroke}
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.52"
          />
          <path
            d="M604 236 C628 310 660 366 712 428 C768 494 818 540 866 576"
            fill="none"
            stroke={branchStroke}
            strokeWidth="4.5"
            strokeLinecap="round"
            opacity="0.46"
          />
          <path
            d="M600 324 C570 378 528 420 470 456 M604 388 C644 438 692 472 750 502 M600 506 C558 550 512 578 458 598 M604 562 C650 592 706 612 764 626"
            fill="none"
            stroke={branchStroke}
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.38"
          />
        </g>

        <g fill={dotFill} opacity="0.44">
          {Array.from({ length: 58 }, (_, index) => {
            const t = index / 58
            const y = 188 + t * 422
            const spread = 156 * (1 - t)
            const x = 600 + Math.sin(index * 2.47) * spread
            const radius = 1.1 + (index % 4) * 0.55
            return <circle key={index} cx={x} cy={y} r={radius} />
          })}
        </g>

        <g fill={goldFill}>
          <path
            d="M600 112 L606 130 L625 130 L610 141 L616 159 L600 148 L584 159 L590 141 L575 130 L594 130 Z"
            opacity="0.92"
          />
          <circle cx="666" cy="286" r="2.6" />
          <circle cx="526" cy="344" r="2.1" />
          <circle cx="702" cy="418" r="2.4" />
          <circle cx="478" cy="476" r="2.0" />
          <circle cx="754" cy="558" r="2.8" />
          <circle cx="438" cy="606" r="1.9" />
        </g>

        <g fill={snowFill} opacity={night ? 0.5 : 0.28}>
          {Array.from({ length: 70 }, (_, index) => {
            const x = ((index * 137) % 1160) + 20
            const y = ((index * 83) % 720) + 30
            return <circle key={index} cx={x} cy={y} r={index % 5 === 0 ? 1.7 : 0.95} />
          })}
        </g>
      </svg>

      <div className="fallback-note" role="status">
        <span className="fallback-kicker">静态水墨 · FALLBACK</span>
        <h2>此境暂未启用三维渲染</h2>
        <p>{reason}</p>
        <p className="fallback-tip">
          可以继续浏览这幅静态水墨；开启浏览器硬件加速，或换用支持 WebGL2 的 Chrome / Edge 后重新研墨。
        </p>
        <button type="button" className="ink-btn primary fallback-retry" onClick={onRetry}>
          重新研墨
        </button>
      </div>
    </div>
  )
}

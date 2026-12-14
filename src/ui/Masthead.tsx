interface MastheadProps {
  introDone: boolean
  dispersed: boolean
  demo: boolean
  statusText: string
  hidden: boolean
}

/**
 * 居中横排下移标题：位于水墨礼盒下方、铃铛与信封之间。
 * 开场「初雪成树」完成后柔和显露；散墨成山水时自动淡隐，不遮挡画芯。
 */
export default function Masthead({
  introDone,
  dispersed,
  demo,
  statusText,
  hidden,
}: MastheadProps) {
  return (
    <header
      className="masthead"
      data-revealed={introDone ? '1' : '0'}
      data-dispersed={dispersed ? '1' : '0'}
      data-hidden={hidden ? '1' : '0'}
    >
      <h1 className="title">墨境·圣诞</h1>
      <p className="subtitle">Merry Christmas · {statusText}</p>
      {demo && (
        <div className="demo-note on" aria-live="polite">
          墨戏 · 空闲演示
        </div>
      )}
    </header>
  )
}

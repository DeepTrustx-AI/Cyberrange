import './art.css'
import { memo, useId } from 'react'

export const RagLabArt = memo(function RagLabArt({ alive = false, className = '' }: { alive?: boolean; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const paint = (name: string) => 'url(#' + id + name + ')'
  const gradients: Record<string, string[]> = {
    mint: ['#E3FCF1', '#86D7BF', '#57B29E', '#398A7B'],
    salmon: ['#FFE0C3', '#FFB183', '#E98664', '#D26C4C'],
    paper: ['#FFFCF5', '#F7ECE0', '#EADDD1', '#DCCBB8'],
    navy: ['#677F9B', '#374962', '#26374D', '#18273A'],
    lens: ['#E5FBFC', '#C1EAE4', '#97DED0', '#69BEB5'],
    edge: ['#DEA785', '#ED916D', '#D77454', '#B75642'],
  }
  return <svg className={className} data-art="rag" viewBox="0 0 320 245" aria-hidden="true">
    <defs>
      {Object.entries(gradients).map(([name, colors]) => <linearGradient key={name} id={id + name} x1=".1" x2=".9" y1="0" y2="1">
        {colors.map((color, i) => <stop key={i} offset={[0, .47, .85, 1][i]} stopColor={color} />)}
      </linearGradient>)}
      <filter id={id + 'shade'} x="-50%" width="200%" y="-50%" height="200%"><feDropShadow dx="3" dy="6" stdDeviation="5" floodColor="#3B2E32" floodOpacity=".19" /></filter>
      <radialGradient id={id + 'ground'}><stop stopColor="#392B3A" stopOpacity=".28" /><stop offset="1" stopColor="#423036" stopOpacity="0" /></radialGradient>
    </defs>
    <ellipse cx="161" cy="207" rx="133" ry="23" fill={paint('ground')} />
    <g transform="translate(15 8) rotate(-5 134 105)" filter={paint('shade')}>
      {['mint', 'salmon'].map((cover, i) => <g key={cover} transform={'translate(' + (i ? 7 : 0) + ' ' + (i ? 91 : 134) + ')'}>
        <path d="M42 5L147 -18Q154 -20 162 -17L229 9Q236 12 236 18V42Q236 49 228 51L119 76Q111 78 102 75L39 51Q32 49 32 42V15Q32 8 42 5" fill={paint(cover)} />
        <path d="M115 49L231 22Q226 33 230 44L116 70Z" fill={paint('paper')} />
        <path d="M124 55L221 33M127 61L220 39" stroke="#B9A08A" opacity=".36" strokeLinecap="round" strokeWidth="1.6" />
        <path d="M43 15Q39 16 39 22L39 40Q39 46 45 47L105 70Q99 57 105 45Z" fill="#76564D" opacity=".12" />
        <path d="M48 23L93 40" stroke="#FFF8DF" strokeOpacity=".67" strokeLinecap="round" strokeWidth="5" />
        <path d="M43 12L148 -11Q155 -13 162 -10L225 14L114 40Q108 41 102 39Z" fill="#FFF5DF" opacity=".42" />
      </g>)}
      <g transform="translate(69 17) rotate(6 55 48)">
        <rect x="2" y="7" width="119" height="124" rx="17" fill="#C9B6A5" />
        <rect width="119" height="124" rx="17" fill={paint('paper')} />
        <path d="M19 19H66" stroke={paint('navy')} strokeWidth="9" strokeLinecap="round" />
        <path d="M20 39H96M20 52H72M20 84H96M20 98H63" stroke="#A6A6AA" strokeWidth="5" opacity=".72" strokeLinecap="round" />
        <path d="M19 68H94" stroke="#F59C6A" strokeWidth="12" strokeLinecap="round" opacity=".74" />
        <path d="M87 0H107V32L97 24L87 32Z" fill={paint('mint')} />
      </g>
    </g>
    <g filter={paint('shade')} className={alive ? 'rg-loupe rg-loupe-active' : 'rg-loupe'}>
      <path d="M217 126L258 168" stroke={paint('navy')} strokeWidth="17" strokeLinecap="round" />
      <path d="M240 151L271 184" stroke={paint('edge')} strokeWidth="27" strokeLinecap="round" />
      <path d="M239 148L270 180" stroke={paint('salmon')} strokeWidth="22" strokeLinecap="round" />
      <path d="M241 143L267 169" stroke="#FFD5AF" strokeWidth="5" strokeLinecap="round" opacity=".72" />
      <circle cx="187" cy="99" r="56" fill="#1E283A" />
      <circle cx="185" cy="94" r="56" fill={paint('navy')} />
      <circle cx="185" cy="94" r="43" fill={paint('lens')} />
      <path d="M160 94L178 110L209 78" fill="none" stroke="#429283" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M161 92L178 107L208 76" fill="none" stroke="#FBF8E9" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M155 80Q162 66 178 62" fill="none" stroke="#FFF" strokeWidth="6" opacity=".86" strokeLinecap="round"/>
    </g>
  </svg>
})

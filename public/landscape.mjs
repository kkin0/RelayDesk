// 以固定种子绘制针叶林、山脊与湖面。相同项目刷新时保持构图稳定。
const artCache=new Map()
export function landscape(tone='pine') {
  if(artCache.has(tone))return artCache.get(tone)
  let seed=92
  function rand(){ seed=(seed*16807)%2147483647;return seed/2147483647 }
  const C={
    pine:['#e7f2e9','#d7ebe3','#fff4cf','#f5c674','#bbd8cb','#9dc7bb','#72ad9d','#438c7d','#216456','#123f39','#cce3d5','#94c4b9'],
    lake:['#e7f3f8','#c9e5f1','#fff3cd','#ffc464','#aecfdc','#8bb7ce','#69a6bd','#387f98','#265973','#16374a','#c8e4ed','#8bc0ce'],
    amber:['#fbf2df','#f9ebcd','#fff6cf','#edb458','#e6ce9b','#d8b17f','#bb8958','#987344','#6c553a','#48392c','#f0dbb5','#dbaf81'],
    iris:['#f1effc','#e1e1f9','#ffe7ca','#fbb883','#ccc9e6','#b2accf','#968dbd','#786fa1','#584b80','#413a60','#e2daef','#aca9d5'],
    clay:['#fff0e8','#f8ded0','#fff1ba','#edac5e','#e9c8b4','#dea185','#bc7e68','#9a634d','#704235','#472f2b','#f0d5bf','#d69f88'],
    slate:['#edf1ef','#dce4e6','#fff6da','#d6b97e','#c3d2d2','#a5baba','#7f989c','#516f73','#324d52','#1e383f','#cedad9','#9fb3b9']
  }[tone]
  const [bg,sky,halo,sun,far,mid,low,ridge,near,deep,lake,water]=C
  function forest(x0,x1,base,min,max,color,gap) {
    let trees=''
    for(let x=x0;x<x1;){
      const y=base(x), size=min+rand()*(max-min)
      trees+=' <use href="#fir" transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') scale('+(size/100*(.72+rand()*.45)).toFixed(3)+' '+(size/100).toFixed(3)+')" fill="'+color+'"/>'
      x+=gap*(rand()+.55)
    }
    return trees
  }
  function rocks(points,variance) {
    let d='M'+points[0]
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],[xx,yy]=points[i]
      for(let j=x+3;j<xx;j+=3+Math.floor(rand()*4)){
        const v=y+(j-x)/(xx-x)*(yy-y)+(rand()-.5)*variance
        d+='L'+j+' '+v.toFixed(1)
      }
      d+='L'+xx+' '+yy
    }
    return d+'V225H'+points[0][0]+'Z'
  }
  const farBank=[[0,144],[95,111],[167,128],[238,91],[255,94],[302,60],[335,72],[375,54],[402,67],[440,44],[463,55],[497,80],[526,72],[584,86],[615,75],[665,97],[695,91],[716,103],[785,71],[875,98]]
  const middle=[[0,179],[80,131],[129,143],[178,126],[232,139],[258,127],[320,95],[347,100],[395,82],[447,108],[473,105],[521,126],[576,111],[633,126],[700,71],[720,76],[786,31],[864,18]]
  const base1=x=>133+16*Math.sin((x-340)/110)+6*Math.cos(x/42)
  const base2=x=>155-0.125*(x-540)-13*Math.cos((x-704)/68)
  let ripples=''
  for(let i=0;i<71;i++){
    const x=256+rand()*560,y=160+rand()*63
    ripples+=`<path d="M${x.toFixed(1)} ${y.toFixed(1)}h${(rand()*60+5).toFixed(0)}" stroke="${(Math.abs(x-537)<55?halo:rand()>.3?'#fff':ridge)}" opacity="${(.14+.55*rand()).toFixed(2)}" stroke-width="${(.35+1.25*rand()).toFixed(1)}"/>`
  }
  const svg=`<svg class="panorama" viewBox="0 0 860 220" preserveAspectRatio="xMaxYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="atmosphere" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".69" stop-color="${halo}"/><stop offset="1" stop-color="${bg}"/></linearGradient>
    <linearGradient id="haze"><stop stop-color="${bg}"/><stop offset=".19" stop-color="${bg}" stop-opacity=".98"/><stop offset=".43" stop-color="${bg}" stop-opacity=".57"/><stop offset=".69" stop-color="${bg}" stop-opacity="0"/></linearGradient>
    <linearGradient id="pond" x2="0" y2="1"><stop stop-color="${lake}"/><stop offset="1" stop-color="${water}"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="${halo}"/><stop offset="1" stop-color="${halo}" stop-opacity="0"/></radialGradient>
    <path id="fir" d="M0-100l-4 17 2-1-6 13 3-1-7 14 6-3-8 15 6-2-11 17 7-3-11 18 10-4-13 17 21-6L-2 0h4l3-9 20 6-13-17 10 4-10-17 6 2-11-17 7 2-9-15 6 3-7-14 4 1-6-14 1 1Z"/>
  </defs>
  <path fill="url(#atmosphere)" d="M0 0h860v220H0z"/>
  <circle cx="549" cy="62" r="150" fill="url(#glow)"/><circle cx="549" cy="62" r="31" fill="${sun}"/>
  <g fill="#fffef3" opacity=".68"><path d="M357 38q13-4 23-3 8-12 21-3 9-4 15 2l35 4ZM568 54q23-4 30-3 7-6 13-4 8-10 22-1 21-1 29 5l47 3Z"/><path d="M485 76q14-5 23-3 9-6 17-3 12-5 23 2l24 4Z"/></g>
  <path d="${rocks(farBank,5)}" fill="${far}"/>
  <path d="m310 109 65-55-12 24 18-7-26 24 85-51-4 11 11 1 7 10 15-4 28 18-13-3-18 1-20-10-16 2-16 16-32 9-37 29Z" fill="${mid}" opacity=".5"/>
  <path d="${rocks(middle,4)}" fill="${mid}"/>
  <path d="m663 119 57-43-8 15 26-7 48-53-11 27 26-19 59-21v106Z" fill="${low}" opacity=".6"/>
  <path d="${rocks(Array.from({length:44},(_,i)=>[i*20,base1(i*20)]),3)}" fill="${low}"/>
  ${forest(185,543,base1,3,15,low,3.5)}
  <path d="${rocks(Array.from({length:18},(_,i)=>[520+i*20,base2(520+i*20)]),3)}" fill="${ridge}"/>
  ${forest(533,860,base2,4,25,ridge,3.4)}
  <path fill="url(#pond)" d="M0 157h860v66H0z"/>
  <path d="M0 157h445l-87 7 33 3-125 11H0ZM540 157h320v31l-203-12 46-4-36-3 6-3Z" fill="${low}" opacity=".35"/>
  ${ripples}
  <path fill="${ridge}" d="M0 118Q253 102 351 161L451 171 0 193Z"/>
  ${forest(199,398,x=>148+(x-300)*.21,9,43,ridge,5)}
  <path fill="${near}" d="M550 169c39-3 55-17 83-14 48-4 124-28 227-54v66c-118 11-215 1-310 2Z"/>
  ${forest(614,854,x=>160-(x-615)*.19,12,54,near,6)}
  <g transform="translate(646 121)">
    <path fill="#b76a39" d="M31 7v-9h5v11Z"/><path d="M34-4q-9-9 1-16 5-5-1-10" stroke="#fffcf0" opacity=".68" stroke-width="3" stroke-linecap="round" fill="none"/>
    <path fill="#fff2c5" d="m0 17 12-15 13 15v17H0Z"/><path fill="#d6925b" d="M25 17h31v17H25Z"/>
    <path fill="#aa4e2e" d="M12 0h34l14 18H25Z"/><path fill="#ef8350" d="m-4 18 16-20 16 20h-5L12 4 0 18Z"/>
    <path fill="${deep}" d="M9 20h7v14H9ZM30 22h7v6h-7zm13 0h7v6h-7z"/><path fill="#ffe4a0" d="M44 23h5v4h-5z"/>
  </g>
  <path d="M558 166q84-10 119-12 73-6 183-37v22q-210 30-302 27Z" fill="${near}"/>
  ${forest(731,879,x=>204-(x-731)*.26,32,109,deep,10)}
  <path d="M587 220c50-17 87-24 133-29 63-6 99-33 140-38v67Z" fill="${deep}"/>
  ${forest(679,749,x=>205-(x-679)*.17,14,59,deep,7)}
  <path fill="${near}" d="M0 151q264-25 414 69H0Z"/>
  ${forest(130,350,x=>176+(x-246)*.28,28,81,near,10)}
  <g fill="none" stroke="${deep}" stroke-width="1.65" stroke-linecap="round"><path d="M587 27q7-1 10 4 3-6 10-7m-2 14q4 0 7 3 2-4 7-5m31-13q4 0 6 2 2-4 6-4"/></g>
  <path fill="url(#haze)" d="M0 0h860v220H0z"/></svg>`
  artCache.set(tone,svg)
  return svg
}

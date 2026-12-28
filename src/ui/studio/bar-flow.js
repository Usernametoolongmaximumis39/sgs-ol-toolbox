// Equal-width cells are unnecessary on a single line. On wrapping, avoid
// a long orphan such as five counters followed by a full-width win rate.
// Find the fewest balanced rows that can show all labels at their natural
// width. A bar holds at most six cells. Live readings have fixed slots and
// never trigger another measurement.
export function barColumns(widths,room){
  if(widths.length<2||widths.reduce((sum,w)=>sum+w,0)<=room)return 0;
  for(let n=Math.ceil(widths.length/2);n>1;n--){
    const spans=Array(n).fill(0);
    widths.forEach((w,i)=>{spans[i%n]=Math.max(spans[i%n],w);});
    if(spans.reduce((sum,w)=>sum+w,0)<=room)return n;
  }
  return 1;
}

export function barFlow(win,host,body){
  let token;
  function invalidate(){token=undefined;}
  function fit(){
    const width=Math.min(640,win.innerWidth);
    if(token===width)return;
    token=width;
    delete body.dataset.columns;
    if(host.hasAttribute('data-stack')||body.childElementCount<2)return;
    body.dataset.measuring='';
    const room=width-2-body.previousElementSibling.offsetWidth-body.nextElementSibling.offsetWidth;
    const sizes=[...body.children].map(b=>Math.ceil(b.getBoundingClientRect().width));
    delete body.dataset.measuring;
    const n=barColumns(sizes,room);
    if(n)body.dataset.columns=n;
  }
  return {invalidate,fit};
}

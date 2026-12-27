(() => {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  if(reduced.matches || !window.IntersectionObserver)return;
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting)continue;
      observer.unobserve(target);
      if(target.matches('.stat b')){
        const value=Number(target.textContent);
        const start=performance.now();
        const count=t=>{
          const pos=Math.min(1,(t-start)/800);
          target.textContent=Math.round((1-(1-pos)**3)*value);
          if(pos<1)requestAnimationFrame(count);
        };
        requestAnimationFrame(count);
      }else{
        target.animate([{opacity:0,transform:'translateY(18px)'},{opacity:1,transform:'none'}],
          {duration:520,easing:'cubic-bezier(.22,.74,.22,1)'});
      }
    }
  },{threshold:.08});
  document.querySelectorAll('.stat b,.pillar,.split,.sec-head,.cta,.res-grid').forEach(el=>observer.observe(el));
  const stage=document.querySelector('.stage');
  const visibility=new IntersectionObserver(([entry])=>stage.classList.toggle('paused',!entry.isIntersecting));
  visibility.observe(stage);
})();
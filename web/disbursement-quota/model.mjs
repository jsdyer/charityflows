// All inputs are cents. Calculate in thousandths of a cent until final display.
export function quota(cents, type) {
  if (!Number.isSafeInteger(cents) || cents<0 || cents>=1e14 || !['foundation','organization'].includes(type)) return null;
  const threshold=type==='foundation'?2500000:10000000;
  const first=cents>threshold?Math.min(100000000,cents):0;
  const upper=Math.max(0,cents-100000000);
  const low=first*35, high=upper*50;
  return {threshold,first,upper,low:Math.round(low/1000),high:Math.round(high/1000),total:Math.round((low+high)/1000)};
}

export function parseAmount(text){
  const clean=text.trim();
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(clean))return null;
  const [whole,fraction='']=clean.replaceAll(',','').split('.');
  return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}

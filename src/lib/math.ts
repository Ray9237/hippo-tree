export const dot = (a:number[],b:number[]) => a.reduce((s,x,i)=>s+x*b[i],0);
export const norm = (a:number[]) => Math.sqrt(a.reduce((s,x)=>s+x*x,0));
export const cosine = (a?:number[],b?:number[]) => (!a||!b)?0: dot(a,b)/(norm(a)*norm(b)+1e-9);
export const sigmoid = (x:number) => 1/(1+Math.exp(-x));
export const logit = (p:number) => Math.log((p+1e-9)/(1-p+1e-9));
export const logisticEdge = (sem:number, ctx:number, cue:number, prior:number) =>
  sigmoid(-1.2 + 1.0*sem + 0.7*ctx + 0.8*cue + 0.4*prior);
export const dirScore = (Eij:number,Eji:number) => (Eij-Eji)/(Eij+Eji+1e-6);

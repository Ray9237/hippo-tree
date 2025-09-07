export const HttpAI = {
  async embed(text: string): Promise<number[]> {
    const r = await fetch('/api/embed',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
    return (await r.json()).vector;
  },
  async relevance(nodeLabel: string, context: string): Promise<number> {
    const r = await fetch('/api/relevance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nodeLabel,context})});
    return (await r.json()).r;
  },
  async direction(iLabel: string, jLabel: string, context: string): Promise<number> {
    const r = await fetch('/api/direction',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({iLabel,jLabel,context})});
    return (await r.json()).d;
  },
  async importance(context: string): Promise<number> {
    const r = await fetch('/api/importance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({context})});
    return (await r.json()).w;
  },
  async extractFindings(context: string, catalog: {id:string;label:string}[]) {
    const r = await fetch('/api/extract-findings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({context,catalog})});
    return (await r.json()).findings as {nodeId:string,state:'present'|'absent'|'unknown',confidence:number}[];
  }
};

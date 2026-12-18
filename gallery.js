export function validPrompt(value) { return Array.from(value.trim()).length >= 5; }
export function cursorFilter(cursor, ascending = false) {
  if (!cursor) return null;
  const op = ascending ? 'gt' : 'lt';
  return `created_at.${op}.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.${op}.${cursor.id})`;
}
// Each reset has its own request generation, so late responses cannot append stale cards.
export class GalleryPager {
  constructor(fetchPage, onPage, onState, size = 20) {
    Object.assign(this, {fetchPage, onPage, onState, size}); this.resetState();
  }
  resetState() { this.version=(this.version||0)+1; this.cursor=null; this.busy=false; this.done=false; this.seen=new Set(); }
  reset() { this.resetState(); return this.load(); }
  async load() {
    if(this.busy||this.done)return;
    const version=this.version; this.busy=true; this.onState('loading');
    try {
      const rows=await this.fetchPage(this.cursor,this.size+1);
      if(version!==this.version)return;
      const page=rows.slice(0,this.size);
      this.done=rows.length<=this.size;
      if(page.length)this.cursor=page[page.length-1];
      const fresh=page.filter(row=>{if(this.seen.has(row.id))return false;this.seen.add(row.id);return true;});
      this.onPage(fresh); this.onState(this.done?'done':'ready');
    } catch(error) { if(version===this.version)this.onState('error',error); }
    finally { if(version===this.version)this.busy=false; }
  }
}

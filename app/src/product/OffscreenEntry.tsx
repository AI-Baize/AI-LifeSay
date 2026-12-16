
import { Link } from 'react-router-dom';

export function OffscreenEntry({origin, search}: {origin:'home'|'ways'|'scenes'; search?:string}) {
  const params = new URLSearchParams({origin});
  if (search) params.set('q',search.slice(0,80));
  return <section className="offscreen-entry" aria-label="低龄离屏活动入口">
    <Link to={'/learn/offscreen?'+params.toString()} className="ux-entry" data-testid={'offscreen-entry-'+origin}>
      <span><strong>{origin==='scenes' ? '亲子离屏场景' : '离屏活动卡'}</strong><small>0 至未满 3 岁 · 家长陪同 · 40 个生活活动</small></span>
      <span aria-hidden="true">›</span>
    </Link>
  </section>;
}

export function OffscreenListenEntry() {
  return <Link className="ux-entry offscreen-entry" to="/listen/offscreen" data-testid="offscreen-entry-listen">
    <span><strong>亲子短听</strong><small>0 至未满 3 岁 · 情境短听、音乐和故事</small></span><span aria-hidden="true">›</span>
  </Link>;
}


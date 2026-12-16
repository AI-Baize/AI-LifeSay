import {useSearchParams} from 'react-router-dom';

export function CourseSearch({compact=false}:{compact?:boolean}) {
  const [query,setQuery]=useSearchParams();
  const value=query.get('q') ?? '';
  return <form className={'course-search'+(compact?' ux-home-search':'')} role="search" key={value} onSubmit={event=>{
    event.preventDefault();
    const q=String(new FormData(event.currentTarget).get('q') ?? '').trim();
    setQuery(current=>{
      const next=new URLSearchParams(current);
      if(q) next.set('q',q); else next.delete('q');
      return next;
    },{replace:true});
  }}><div className="course-search-field"><input name="q" type="search" aria-label="搜索课程" defaultValue={value} placeholder="输入标题、场景或英文词语"/><button type="submit">搜索</button></div></form>;
}

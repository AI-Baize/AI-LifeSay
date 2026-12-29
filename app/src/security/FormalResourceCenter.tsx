import {StandaloneListenEntry} from '../product/StandaloneListenEntry';
import FormalControlledReader from './FormalControlledReader';
import FormalAdultR18 from './FormalAdultR18';
import developerQr from '../assets/developer-wechat.png';
import { useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Link, useSearchParams } from 'react-router-dom';
import './ux-formal-resources.css';
import { create } from 'zustand';
import { isOperationTestBuild, isLocalProductionAcceptanceBuild } from './formalLevelTrust';
import { importFormalLevelArchive, importFormalLevelLicense, listFormalLevels } from './formalLevelImport';

import { AppModal } from '../product/AppModal';
import { useCourseIndex } from '../product/formalCourseData';
import { freeR17ImportAvailable, importFreeR17Music } from './freeR17Music';

const device = registerPlugin<{shareFormalRequest(options?: {operationRequest: boolean; saveToFile?: boolean}): Promise<{status: string}>}>('DeviceApplication');
type ImportKind = 'archive' | 'license';
type ImportJob = {id: number; kind: ImportKind; name: string; status: '加载中' | '已完成' | '导入失败'; error?: string; progress?: string};
const useImportJobs = create<{jobs: ImportJob[]}>(() => ({jobs: []}));
let importSequence = 0;
let importQueue = Promise.resolve();

function enqueueImports(files: File[], kind: ImportKind) {
  const batch: ImportJob[] = files.map(file => ({id: ++importSequence, kind, name: file.name, status: '加载中'}));
  useImportJobs.setState(({jobs}) => ({jobs: [...batch, ...jobs]}));
  importQueue = importQueue.then(async () => {
    for (const [index, file] of files.entries()) {
      let result: Pick<ImportJob, 'status' | 'error'>;
      try {
        if (kind === 'archive') await importFormalLevelArchive(file,(completed,total)=>useImportJobs.setState(({jobs})=>({jobs:jobs.map(job=>job.id===batch[index]!.id?{...job,progress:`${completed}/${total}`}:job)})));
        else await importFormalLevelLicense(file);
        result = {status: '已完成'};
      } catch (error) {
        result = {status: '导入失败', error: error instanceof Error ? error.message : '请重新选择文件'};
      }
      const id = batch[index]!.id;
      useImportJobs.setState(({jobs}) => ({jobs: jobs.map(job => job.id === id ? {...job, ...result} : job)}));
    }
  });
}

function ImportHistory({jobs,retry}: {jobs: ImportJob[]; retry: (kind: ImportKind) => void}) {
  const [expanded, setExpanded] = useState(false);
  const [filter,setFilter] = useState<'all'|'failed'>('all');
  if (!jobs.length) return null;
  const visible = filter === 'failed' ? jobs.filter(job => job.status === '导入失败') : jobs;
  return <section className="card resource-history" aria-labelledby="resource-import-history-title">
    <h2 id="resource-import-history-title">导入结果</h2>
    <div className="row" role="group" aria-label="导入结果筛选">
      <button type="button" aria-pressed={filter === 'all'} onClick={() => {setFilter('all');setExpanded(false);}}>全部</button>
      <button type="button" aria-pressed={filter === 'failed'} onClick={() => {setFilter('failed');setExpanded(false);}}>导入失败</button>
    </div>
    <div aria-live="polite">
      {!visible.length && <p role="status">没有失败记录。</p>}
      {(expanded ? visible : visible.slice(0, 2)).map(job => <article key={job.id}>
        <h3>{job.name}</h3><p><strong>{job.status}</strong>{job.status==='加载中'&&job.progress&&<span> · 正在校验与保存 {job.progress}</span>}{job.error && <span> · {job.error}</span>}</p>
        {job.status === '导入失败' && <button onClick={() => retry(job.kind)}>{job.kind === 'archive' ? '重新选择资源包' : '重新选择设备许可'}</button>}
      </article>)}
    </div>
    {visible.length > 2 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '收起' : `展开全部（${visible.length}）`}</button>}
  </section>;
}

function FreeR17MusicImport() {
  const {index}=useCourseIndex();
  const pick=useRef<HTMLInputElement>(null);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  async function handle(file:File) {
    if(!index||busy)return;
    setBusy(true);setStatus('正在校验免费音乐包…');
    try{
      await importFreeR17Music(file,index);
      setStatus('30 首免费音乐已导入。打开「听一听 → 音乐」播放新版。');
    }catch(e){setStatus(e instanceof Error?e.message:'免费音乐包导入失败');}
    finally{setBusy(false);}
  }
  return <section className="card"><h2>免费音乐资源包</h2><p>下载后单独导入，无需付费或设备许可。不影响已有课程。</p>
    <button type="button" disabled={!index||busy} onClick={()=>pick.current?.click()}>导入免费音乐包</button>
    <input hidden ref={pick} type="file" accept=".zip" aria-label="免费音乐 ZIP 文件" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void handle(file);}}/>
    <p role="status">{status}</p>
  </section>;
}

export default function FormalResourceCenter() {
  const [qrOpen,setQrOpen] = useState(false);
  const [query] = useSearchParams();
  const archiveInput = useRef<HTMLInputElement>(null);
  const licenseInput = useRef<HTMLInputElement>(null);
  const pick = (kind: ImportKind) => (kind === 'archive' ? archiveInput : licenseInput).current?.click();
  const isRequest = query.get('view') === 'request';
  const [message, setMessage] = useState('');
  const [requestBusy, setRequestBusy] = useState(false);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listFormalLevels>>>([]);
  const [listError, setListError] = useState('');
  const [loading,setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const jobs = useImportJobs(state => state.jobs);

  useEffect(() => {
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const current = ++generation;
      try {
        const installed = await listFormalLevels();
        if (active && current === generation) { setRows(installed); setListError(''); setLoading(false); }
      } catch (error) {
        if (active && current === generation) {setListError(error instanceof Error ? error.message : '无法读取课程');setLoading(false);}
      }
    };
    void refresh();
    window.addEventListener('lifesay-resources-changed', refresh);
    return () => { active = false; window.removeEventListener('lifesay-resources-changed', refresh); };
  }, []);

  const request = async (saveToFile: boolean) => {
    setRequestBusy(true);setMessage('');
    try {
      if (saveToFile) {
        const result = await device.shareFormalRequest({operationRequest:true,saveToFile:true});
        setMessage(result.status==='saved'?'设备申请已保存':'已取消保存');
      } else {
        await device.shareFormalRequest({operationRequest:true});
        setMessage('已打开系统分享，请确认接收人。');
      }
    } catch {setMessage(saveToFile?'无法保存设备申请，请重试。':'无法生成设备申请，请检查设备和应用身份。');}
    finally {setRequestBusy(false);}
  };
  const adultR18Id=query.get('adultPhonics');
  if (adultR18Id) return <FormalAdultR18 key={adultR18Id} id={adultR18Id}/>;
  const readerId=query.get('reader');
  if (readerId) return <FormalControlledReader key={readerId} id={readerId}/>;
  if (isRequest) return <section className="ux-resources ux-device-request">
    <Link className="button-link" to="/settings/resources">‹ 返回课程资源</Link>
    <h1 tabIndex={-1}>设备申请</h1><p>为这台设备申请课程许可。设备申请不等于课程许可。</p>
    <ol>
      <li className="card"><h2>生成设备申请</h2><p>申请包含项目、环境、应用版本、申请编号、设备公钥和协议能力，不含私钥。把原始 JSON 文件私密交给运营者。</p></li>
      <li className="card"><h2>交给可信的运营者</h2><p>请在系统分享中核对接收人。打开分享面板并不代表已发送。</p></li>
      <li className="card"><h2>收到许可后导入</h2><p>将运营者签发、与本设备和课程匹配的许可文件导入资源页。</p><Link to="/settings/resources">返回资源页导入设备许可</Link></li>
    </ol>
    {!Capacitor.isNativePlatform() && <p role="status">请在 Android 应用中生成或保存本机设备申请。</p>}
    <div className="ux-resource-actions">
      <button className="primary" disabled={requestBusy||!Capacitor.isNativePlatform()} onClick={() => void request(false)}>生成并私密分享设备申请</button>
      <button disabled={requestBusy||!Capacitor.isNativePlatform()} onClick={() => void request(true)}>保存设备申请文件</button>
    </div>
    <p role="status">{requestBusy ? '正在准备设备申请…' : message}</p>
  </section>;

  return <section className="ux-resources"><Link className="button-link" to="/me">‹ 返回我的</Link><h1 tabIndex={-1}>课程资源</h1>
    <p>{import.meta.env.VITE_FORMAL_TRUST_PREVIEW === '1' ? '正式签发身份联测版。请仅导入经批准、与当前正式身份匹配的资源和设备许可。' : import.meta.env.VITE_GITHUB_RELEASE === '1' ? '免费场景随 App 提供。新增课程开放后，可导入运营者提供的加密资源包和本机设备许可。' : isLocalProductionAcceptanceBuild() ? '本地生产验收版，请导入配套课程和设备许可。' : isOperationTestBuild() ? '内部签发联测版，请导入配套测试课程和设备许可。' : '课程资源保存在本机。当前正式签名身份尚未配置，暂不能导入新课程。'}</p>
    <p>可以先保存资源包，导入匹配的本机许可后即可使用对应课程。</p>
    <div className="ux-resource-actions">
      <button className="primary ux-resource-action ux-resource-action-featured" type="button" onClick={() => pick('archive')}><strong>选择课程资源包</strong><small>ZIP 文件 · 支持多选</small></button>
      <button className="ux-resource-action" type="button" onClick={() => pick('license')}><strong>选择设备许可</strong><small>JSON 文件 · 运营者签发</small></button>
    </div>
    <input hidden ref={archiveInput} aria-label="课程资源 ZIP 文件" type="file" multiple accept=".zip" onChange={event => {
      const files = Array.from(event.currentTarget.files ?? []); if (files.length) enqueueImports(files, 'archive');event.currentTarget.value = '';
    }}/>
    <input hidden ref={licenseInput} aria-label="设备许可 JSON 文件" type="file" multiple accept=".json" onChange={event => {
      const files = Array.from(event.currentTarget.files ?? []); if (files.length) enqueueImports(files, 'license');event.currentTarget.value = '';
    }}/>
    <p><Link className="button-link" to="/settings/resources?view=request">生成设备申请 ›</Link></p>
    <ImportHistory jobs={jobs} retry={pick}/>
    {freeR17ImportAvailable() && <FreeR17MusicImport/>}<section className="card"><StandaloneListenEntry/></section>
    <section className="card resource-history" aria-labelledby="imported-resource-title">
      <h2 id="imported-resource-title">查看已导入资源</h2>
      {loading ? <p role="status">正在读取课程资源…</p> : listError ? <p role="alert">{listError}</p> : rows.length ? <>
        {(expanded ? rows : rows.slice(0, 1)).map(row => <article key={row.id}>
          <h3>{row.archiveName}</h3><p className="product-muted">{row.level} · 资源版本：{row.version}</p>
          <p>已导入 · {row.authorized ? '已授权，可使用' : '未授权，暂不可使用'}</p>
          {row.authorized && row.profile==='lifesay-runtime-adult-lessons-v1' && <Link className="button-link" to={'/settings/resources?adultPhonics='+encodeURIComponent(row.id)}>打开家长备课拼读</Link>}
          {row.authorized && row.profile==='lifesay-runtime-controlled-reader-v1' && <Link className="button-link" to={'/settings/resources?reader='+encodeURIComponent(row.id)}>打开受控小读本</Link>}
          {!row.authorized && <button onClick={() => pick('license')}>导入匹配设备许可</button>}
        </article>)}
        {rows.length > 1 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '收起' : `展开全部（${rows.length}）`}</button>}
      </> : <p>暂无已导入资源。</p>}
    </section>
    <section className="course-contact card"><h2>获取更多课程</h2><p>更多课程请联系 <strong>Baize_Cyber</strong>。</p><button className="developer-qr-preview" aria-label="查看开发者二维码大图" onClick={() => setQrOpen(true)}><img src={developerQr} alt="开发者白泽微信二维码"/></button>
      {qrOpen && <AppModal title="开发者微信" className="developer-qr-dialog" onClose={() => setQrOpen(false)} initialFocus="#close-resource-qr"><img src={developerQr} alt="开发者白泽微信二维码原图"/><button id="close-resource-qr" onClick={() => setQrOpen(false)}>关闭</button></AppModal>}
    </section>
  </section>;
}

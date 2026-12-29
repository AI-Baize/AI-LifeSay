import { useState } from 'react';
import { AppModal } from './AppModal';
import './listeningScenePicker.css';
import { ChevronIcon } from '../components/DisclosureCue';
import type { CourseIndex, FormalScene, ListeningKind } from './formalCourseData';

function displayName(value: string | undefined, identifiers: Array<string | undefined>) {
  const name = value?.trim();
  if (!name || identifiers.some(id => name.toUpperCase() === id?.toUpperCase()) ||
      /^(?:SG\d{2}(?:\.\d{2})?|SP\.[A-Z]+|[CT]\d{2}|(?:SC|D|X)\d+(?:-\d+)*|SC-[A-Z0-9-]+)$/i.test(name)) return undefined;
  return name;
}

export function listeningSceneGroups(index: CourseIndex | null, kind: ListeningKind) {
  const programs = new Map(index?.listening_programs?.filter(program => program.kind === kind).map(program => [program.scene_id, program]));
  const groups = new Map<string, FormalScene[]>();
  for (const scene of index?.scenes ?? []) {
    const program = programs.get(scene.scene_id);
    if (!program || /1128.*验收|验收.*1128/u.test(scene.title)) continue;
    const fallbackGroup = scene.licensed_level_id ? `${scene.licensed_level_id}:${scene.category}` : scene.category;
    const namesToHide = [scene.scene_id, scene.category, scene.licensed_level_id, fallbackGroup];
    // Merge identical, authenticated themes across levels, but never conflate
    // two packages that reuse a category code for different titles.
    const theme = displayName(scene.category_title, namesToHide);
    const group = theme ? JSON.stringify([scene.category, theme]) : fallbackGroup;
    const title = displayName(scene.title, namesToHide) ?? displayName(program.title, namesToHide) ?? '未命名小场景';
    const scenes = groups.get(group) ?? [];
    scenes.push(title === scene.title ? scene : { ...scene, title });
    groups.set(group, scenes);
  }
  return groups;
}

export function ListeningScenePicker({ groups, labels, selected, onConfirm, onCancel, sceneLabel, validateSelection }: {
  groups: Map<string, FormalScene[]>;
  labels: Record<string, string>;
  selected: string[];
  sceneLabel?: (scene: FormalScene) => string;
  onConfirm: (ids: string[]) => void;
  validateSelection?: (ids: string[]) => string | undefined;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(selected);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const query = filter.trim().toLocaleLowerCase();
  const toggleScenes = (ids: string[], checked: boolean) => {
    setDraft(previous => checked ? [...new Set([...previous, ...ids])] : previous.filter(id => !ids.includes(id)));
  };
  const availableIds = new Set([...groups.values()].flat().map(scene => scene.scene_id));
  const selectedAvailable = draft.filter(id => availableIds.has(id));
  const invalidSelection=validateSelection?.(selectedAvailable);
  const sceneName = (scene: FormalScene) => sceneLabel?.(scene) ?? scene.title;
  const filtered = [...groups].flatMap(([group, scenes]) => {
    const first = scenes[0];
    const ids = [group, first?.category, first?.licensed_level_id];
    const title = displayName(first?.category_title, ids) ?? displayName(labels[group], ids) ??
      displayName(first && labels[first.category], ids) ??
      displayName(first?.licensed_level_id ? labels[first.licensed_level_id] : undefined, ids) ?? '其他场景';
    const visible = scenes.filter(scene => (!onlySelected || draft.includes(scene.scene_id)) &&
      (!query || title.toLocaleLowerCase().includes(query) || sceneName(scene).toLocaleLowerCase().includes(query)));
    return visible.length ? [{group, title, scenes, visible}] : [];
  });
  return <AppModal className="listen-scene-modal" titleClassName="listen-picker-header" title="选择场景" onClose={onCancel}>
      <button className="ux-picker-close" type="button" aria-label="关闭选择场景" onClick={onCancel}>×</button>
      <label className="listen-picker-search">搜索场景名称
        <input type="search" value={filter} onChange={event => setFilter(event.currentTarget.value)}/>
      </label>
      <div className="ux-picker-filters" role="group" aria-label="显示场景">
        <button type="button" aria-pressed={!onlySelected} onClick={() => setOnlySelected(false)}>所有主题</button>
        <button type="button" aria-pressed={onlySelected} onClick={() => setOnlySelected(true)}>只看已选 {selectedAvailable.length}</button>
      </div>
      <div className="listen-picker-content">
        {!groups.size && <p className="listen-picker-empty" role="status">当前栏目暂无可选场景。</p>}
        {filtered.map(({group, scenes, title, visible}) => {
          const ids = visible.map(scene => scene.scene_id);
          const checkedCount = ids.filter(id => draft.includes(id)).length;
          const expanded = !!query || onlySelected || expandedGroups.includes(group);
          return <div key={group} role="group" aria-label={title}>
            {query || onlySelected ? <p className="listen-group-match"><strong className="listen-group-title">{title}</strong><span>{checkedCount}/{ids.length} 已选</span></p> :
            <button className="listen-group-toggle" aria-expanded={expanded} onClick={() => setExpandedGroups(previous => expanded ? previous.filter(id => id !== group) : [...previous, group])}><span className="listen-group-title">{title}</span><span>{checkedCount}/{ids.length} 已选 <ChevronIcon up={expanded}/></span></button>}
            {expanded && <>{!onlySelected && <label className="listen-text-option listen-text-subscene">{visible.length === scenes.length ? '全部小场景' : '全部匹配小场景'}
              <input type="checkbox" checked={checkedCount === ids.length}
                ref={input => { if (input) input.indeterminate = checkedCount > 0 && checkedCount < ids.length; }}
                onChange={event => toggleScenes(ids, event.currentTarget.checked)}/>
            </label>}
            {visible.map(scene => <label key={scene.scene_id} className="listen-text-option listen-text-subscene"><span className="listen-subscene-title">{sceneName(scene)}</span>
              <input type="checkbox" aria-label={sceneName(scene)} checked={draft.includes(scene.scene_id)} onChange={event => toggleScenes([scene.scene_id], event.currentTarget.checked)}/>
            </label>)}</>}
          </div>;
        })}
        {!!groups.size && !filtered.length && <p className="listen-picker-empty" role="status">{query ? '没有匹配场景。' : '尚未选择场景。'} {query ? <button type="button" onClick={() => setFilter('')}>清空搜索</button> : <button type="button" onClick={() => setOnlySelected(false)}>查看所有主题</button>}</p>}
      </div>
      {invalidSelection && <p className="listen-picker-empty" role="status">{invalidSelection}</p>}
      <div className="listen-picker-footer"><span role="status">已选 {selectedAvailable.length} 个小场景</span><div className="listen-picker-actions"><button className="primary" disabled={!selectedAvailable.length||!!invalidSelection} onClick={() => onConfirm(selectedAvailable)}>确认选择</button><button onClick={onCancel}>取消</button></div></div>
  </AppModal>;
}

import {useRef} from 'react';
import {useProductStore} from './store';
import type {LearningRecord} from './learningHistory';
export function useLearningRecord(existingId?:string) {
  const save=useProductStore(state=>state.recordLearning);
  const id=useRef<string|undefined>(existingId);
  return (entry: Omit<LearningRecord,'id'|'at'>, keepTime=false) => {
    id.current ??= globalThis.crypto?.randomUUID?.() ?? ('lesson-'+Date.now()+'-'+Math.random().toString(36).slice(2));
    const at=keepTime?useProductStore.getState().data.learningHistory.find(row=>row.id===id.current)?.at:Date.now();
    return at===undefined?false:save?.({...entry,id:id.current,at})??false;
  };
}


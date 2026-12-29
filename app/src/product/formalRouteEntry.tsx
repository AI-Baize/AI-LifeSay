import { lazy, type ComponentProps } from 'react';
import type { FormalCourseListPage } from './FormalLearning';

type ListProps = ComponentProps<typeof FormalCourseListPage>;
type RouteProps = { kind: 'list'; listProps: ListProps } | { kind: 'scene' };

// Both entry points initialize the SAME lazy component. A visible directory
// proves this component has resolved; entering a detail need not suspend again
// just to resolve another wrapper around the already-loaded module.
const FormalRoute = lazy(() => import('./FormalLearning').then(module => ({
  default: function ResolvedFormalRoute(props: RouteProps) {
    return props.kind === 'list' ? <module.FormalCourseListPage {...props.listProps}/> : <module.FormalCourseScenePage/>;
  }
})));

export function FormalCourseList(props: ListProps) {
  return <FormalRoute kind="list" listProps={props}/>;
}
export function FormalCourseScene() {
  return <FormalRoute kind="scene"/>;
}

import { renderWidget, usePlugin } from '@remnote/plugin-sdk';
import { ManagerView } from './ManagerView';

renderWidget(function Manager() {
  return <ManagerView plugin={usePlugin()} />;
});

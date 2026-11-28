import '@fontsource-variable/inter';
import './styles.css';
import './ui/workspaces.css';
import { state } from './app/state';
import { applyPrefs } from './ui/settings';
import { mountShell } from './app/shell';
import { wireController, checkRecovery } from './app/actions';
import { wireKeys } from './app/keys';

applyPrefs(state.prefs);
wireController();
mountShell(document.getElementById('app')!);
wireKeys();
void checkRecovery();

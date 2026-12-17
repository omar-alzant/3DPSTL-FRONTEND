// /private/separators — the toe separator editor, for invited people only (see Admin → Private tools).
import FeatureGuard from '../components/FeatureGuard.jsx';
import { useLang } from '../i18n/LanguageContext';
import SeparatorEditor from './SeparatorEditor.jsx';
import '../Style/Studio.css';
import './separators.css';

export default function SeparatorPage() {
  const { dir, lang } = useLang();
  return (
    <FeatureGuard feature="separators">
      <div className="studio" dir={dir} lang={lang}>
        <SeparatorEditor />
      </div>
    </FeatureGuard>
  );
}

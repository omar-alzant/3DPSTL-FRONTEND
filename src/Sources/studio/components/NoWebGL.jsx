import { useLang } from '../../i18n/LanguageContext';

// shown instead of the 3D preview when the browser cannot draw 3D (no WebGL)
export default function NoWebGL() {
  const { tx } = useLang();
  return (
    <div className="sd-no3d" role="note">
      <div className="sd-no3d-icon" aria-hidden="true">🧊</div>
      <p className="sd-no3d-title">{tx('3D preview is not available on this device', 'المعاينة ثلاثية الأبعاد غير متاحة على هذا الجهاز')}</p>
      <p className="sd-no3d-text">
        {tx(
          'Your browser cannot show 3D. Try an up-to-date Chrome, Safari or Firefox, or turn on hardware acceleration in your browser settings.',
          'متصفحك لا يستطيع عرض المجسّمات ثلاثية الأبعاد. جرّب نسخة حديثة من Chrome أو Safari أو Firefox، أو فعّل تسريع الرسوميات من إعدادات المتصفح.'
        )}
      </p>
    </div>
  );
}

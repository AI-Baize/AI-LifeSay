package org.aibaize.lifesay.standalone;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.os.Build;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.KeyStore;

/** Existing production device identity, used only inside native admission. Never generate/export it here. */
final class StandaloneAndroidFormalDevice implements StandaloneDeviceEnvelope.Device {
  private static final String APP="org.aibaize.lifesay";
  private static final String ALIAS="lifesay-device-v3";
  private static final String ORIGINAL_APK_CERT="c70cfbed9717ad4af344cbc38dbbfa01af12114bbe91772663cfa8c61a5b132d";
  private final Context app;
  private final long minimumVersion;
  StandaloneAndroidFormalDevice(Context context,long minimumVersion) {
    this.app=context.getApplicationContext();this.minimumVersion=minimumVersion;
  }
  int verifiedAppVersion() throws GeneralSecurityException {
    try {
      if(Build.VERSION.SDK_INT<28||!APP.equals(app.getPackageName())||
          (app.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE)!=0)throw new GeneralSecurityException();
      PackageInfo p=app.getPackageManager().getPackageInfo(APP,PackageManager.GET_SIGNING_CERTIFICATES);
      if(p.getLongVersionCode()<minimumVersion||p.signingInfo==null||p.signingInfo.hasMultipleSigners())throw new GeneralSecurityException();
      android.content.pm.Signature[] current=p.signingInfo.getApkContentsSigners();
      if(current==null||current.length!=1||!ORIGINAL_APK_CERT.equals(StandaloneDeviceEnvelope.digest(current[0].toByteArray())))throw new GeneralSecurityException();
      if(p.getLongVersionCode()>Integer.MAX_VALUE)throw new GeneralSecurityException();
      return (int)p.getLongVersionCode();
    }catch(Exception e){throw new GeneralSecurityException("STANDALONE_FORMAL_APP_NOT_ADMITTED");}
  }
  private KeyStore checkedStore() throws GeneralSecurityException {
    verifiedAppVersion();
    try{
      KeyStore s=KeyStore.getInstance("AndroidKeyStore");s.load(null);
      if(!s.containsAlias(ALIAS)||s.getCertificate(ALIAS)==null)throw new GeneralSecurityException();
      return s;
    }catch(Exception e){throw new GeneralSecurityException("STANDALONE_FORMAL_DEVICE_NOT_ADMITTED");}
  }
  @Override public String spkiHash()throws GeneralSecurityException {
    return StandaloneDeviceEnvelope.digest(checkedStore().getCertificate(ALIAS).getPublicKey().getEncoded());
  }
  @Override public byte[] unwrap(byte[] ciphertext)throws GeneralSecurityException {
    Key k=checkedStore().getKey(ALIAS,null);
    if(k==null)throw new GeneralSecurityException("STANDALONE_FORMAL_DEVICE_NOT_ADMITTED");
    return StandaloneDeviceEnvelope.unwrapInDevice(k,ciphertext);
  }
}

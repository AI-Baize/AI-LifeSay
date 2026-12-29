package org.aibaize.lifesay.standalone;

import android.content.Context;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.PublicKey;
import java.security.interfaces.RSAPublicKey;
import java.util.Base64;
import java.util.UUID;

/** Candidate only. No plugin entry point, no signing/installation, no replacement or export of the existing private key. */
final class StandaloneAndroidRequestBridge {
 static final boolean ENABLED=R28FormalReleaseGate.RELEASE_ENABLED;
 static final String PROFILE="lifesay-standalone-device-request-v1";
 static final String PROJECT="aienglish", APP="org.aibaize.lifesay";
 static final String CERT="c70cfbed9717ad4af344cbc38dbbfa01af12114bbe91772663cfa8c61a5b132d";
 static final String ALIAS="lifesay-device-v3";
 static final long TTL_MS=120000;
 private final State state=new State();
 private final StandaloneAndroidChallengeCoordinator coordinator=new StandaloneAndroidChallengeCoordinator();

 /** Records the native-generated ID and binds native-only state to the exact paid archive. */
 synchronized Request begin(Context app,StandaloneNativeAdmission.Pin route)throws GeneralSecurityException{
  guard(); exactPaid(route);
  final StandaloneAndroidFormalDevice device=new StandaloneAndroidFormalDevice(app,route.minCode());
  int version=device.verifiedAppVersion();
  byte[] spki=publicSpki();
  if(!StandaloneDeviceEnvelope.digest(spki).equals(device.spkiHash()))throw deny();
  long now=System.currentTimeMillis();
  Entry e=state.begin(route,version,spki,now);
  try {coordinator.begin(app,route,e.request.requestId(),e.request.expiresAtMs());}
  catch(GeneralSecurityException err){state.cancel();throw err;}
  return e.request; // Only public wire metadata. Issuer must verify possession and authority independently.
 }
 synchronized StandaloneDeviceProof.Assertion answer(Context app,StandaloneNativeAdmission.Pin route,
        StandaloneDeviceProof.Input challenge)throws GeneralSecurityException{
  guard(); exactPaid(route);
  final StandaloneAndroidFormalDevice device=new StandaloneAndroidFormalDevice(app,route.minCode());
  Entry exact=state.require(route,device.verifiedAppVersion(),device.spkiHash(),System.currentTimeMillis());
  StandaloneDeviceProof.Assertion proof=coordinator.answer(app,route,challenge);
  state.complete(exact);
  return proof;
 }
 synchronized void cancel(){state.cancel();coordinator.cancel();}
 private static byte[] publicSpki()throws GeneralSecurityException{
  try{
   final KeyStore s=KeyStore.getInstance("AndroidKeyStore"); s.load(null);
   if(!s.containsAlias(ALIAS)||s.getCertificate(ALIAS)==null)throw deny();
   PublicKey p=s.getCertificate(ALIAS).getPublicKey();
   if(!(p instanceof RSAPublicKey rsa)||rsa.getModulus().bitLength()!=2048||!"X.509".equals(p.getFormat()))throw deny();
   byte[] spki=p.getEncoded();
   if(spki==null||spki.length<128||spki.length>1024)throw deny();
   return spki;
  }catch(Exception ex){throw deny();}
 }
 private static void exactPaid(StandaloneNativeAdmission.Pin r)throws GeneralSecurityException{
  if(r==null||!r.paid()||r!=StandaloneReleasePins.exact(r.archiveHash()))throw deny();
 }
 private static void guard()throws GeneralSecurityException{if(!ENABLED)throw deny();}
 private static GeneralSecurityException deny(){return new GeneralSecurityException("STANDALONE_NATIVE_REQUEST_DISABLED_OR_NOT_BOUND");}
 record Request(String profile,String project,String appId,String signerSha256,int appCode,String requestId,
        String scope,String version,String manifestSha256,String archiveSha256,String publicSpki,String deviceKeySha256,
        long createdAtMs,long expiresAtMs){
  /** Compact UTF-8, exact protocol field order. State only supplies validated ASCII tokens. */
  byte[] wire(){
   return String.format(java.util.Locale.ROOT,
    "{\"profile\":\"%s\",\"project\":\"%s\",\"appId\":\"%s\",\"signerSha256\":\"%s\",\"appCode\":%d,\"requestId\":\"%s\",\"scope\":\"%s\",\"version\":\"%s\",\"manifestSha256\":\"%s\",\"archiveSha256\":\"%s\",\"publicSpki\":\"%s\",\"deviceKeySha256\":\"%s\",\"createdAtMs\":%d,\"expiresAtMs\":%d}",
    profile,project,appId,signerSha256,appCode,requestId,scope,version,manifestSha256,archiveSha256,publicSpki,deviceKeySha256,createdAtMs,expiresAtMs)
    .getBytes(java.nio.charset.StandardCharsets.UTF_8);
  }
 }
 record Entry(StandaloneNativeAdmission.Pin route,Request request){}
 static final class State {
  private Entry pending;
  Entry begin(StandaloneNativeAdmission.Pin route,int code,byte[] spki,long now)throws GeneralSecurityException{
   if(route==null||!route.paid()||route.entitlement()==null||route.minCode()<1||code<route.minCode()||
      !ident(route.scope())||!ident(route.version())||!hex(route.manifestHash())||!hex(route.archiveHash())||
      spki==null||spki.length<128||spki.length>1024||now<1||now>9007199254740991L-TTL_MS)throw deny();
   if(pending!=null&&now<pending.request.expiresAtMs())throw deny();
   String id=UUID.randomUUID().toString(), device=StandaloneDeviceEnvelope.digest(spki);
   Request request=new Request(PROFILE,PROJECT,APP,CERT,code,id,route.scope(),route.version(),route.manifestHash(),
     route.archiveHash(),Base64.getEncoder().encodeToString(spki),device,now,now+TTL_MS);
   return pending=new Entry(route,request);
  }
  Entry require(StandaloneNativeAdmission.Pin route,int code,String digest,long now)throws GeneralSecurityException{
   if(pending==null||route!=pending.route||now<pending.request.createdAtMs()||now>=pending.request.expiresAtMs()||
      code!=pending.request.appCode()||!pending.request.deviceKeySha256().equals(digest))throw deny();
   return pending;
  }
  void complete(Entry exact)throws GeneralSecurityException{
   if(pending==null||pending!=exact)throw deny();cancel();
  }
  void cancel(){pending=null;}
  private static boolean ident(String s){return s!=null&&s.matches("[A-Za-z0-9_.-]{1,100}");}
  private static boolean hex(String s){return s!=null&&s.matches("[a-f0-9]{64}");}
 }
}


package org.aibaize.lifesay.standalone;
import android.content.Context;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/** Isolated candidate. Must not be registered in a plugin or enabled without separate approval. */
final class StandaloneAndroidChallengeCoordinator {
 static final boolean ENABLED = R28FormalReleaseGate.RELEASE_ENABLED;
 static final String PIN = "714527341960c07b31cc9102d95bbaf5fc393e63244aa54129e6e7a4da088eac";
 private static final String DER_B64 = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAr4YfCl/yK/afi9CrCfEOS93z5+60TOphfoOjnLdSs4VaXRIt1SCNFa2tDa7B1OcZW8Sb67i1s5UNg1MUuclD5zi4eM3j8qCFSAWwnbE6JHZw/N8jroGdYJlwDUk9Rf870m+n1AO/QqfDNjNySUIoWoHXZXiHeHSLGhKVn/rQNeSKLG3/JuAxtGR93weRUan5h0Ol69V8iggkUTBPQwwJi/6L5hMS1Bsf0ODLYrIkIqgi+vE82jxiR9sKL8G0OLHnhe/EYZOU5yIhmMa9zMO7zjRkEOntS557r8QaXWMDUF6YR+zirUicHd/lYeCRv5ls0mJLhO15ruY2HKXoHbZgaQIDAQAB";
 private final Pending pending = new Pending();
 static PublicKey verifiedChallengeSigner() throws GeneralSecurityException {
  byte[] der=Base64.getDecoder().decode(DER_B64);
  if(!StandaloneDeviceEnvelope.digest(der).equals(PIN))throw denied();
  PublicKey k=KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(der));
  if(!(k instanceof RSAPublicKey r)||r.getModulus().bitLength()!=2048||!java.util.Arrays.equals(der,k.getEncoded()))throw denied();
  return k;
 }
 /** Native-only call with requestID from the verified outstanding formal request, never web/file input. */
 synchronized void begin(Context app,StandaloneNativeAdmission.Pin route,String nativeVerifiedRequestId,long validUntilMs)
     throws GeneralSecurityException {
  enabled();
  if(route==null||!route.paid()||StandaloneReleasePins.exact(route.archiveHash())!=route)throw denied();
  new StandaloneAndroidFormalDevice(app,route.minCode()).verifiedAppVersion();
  pending.arm(route,nativeVerifiedRequestId,System.currentTimeMillis(),validUntilMs);
 }
 synchronized StandaloneDeviceProof.Assertion answer(Context app,StandaloneNativeAdmission.Pin route,
        StandaloneDeviceProof.Input message)throws GeneralSecurityException {
  enabled();
  Entry e=pending.require(route,System.currentTimeMillis());
  StandaloneDeviceProof.Assertion answer=StandaloneAndroidProofAdapter.answer(app,route,e.requestId(),
      verifiedChallengeSigner(),PIN,message);
  pending.consume(e);
  return answer; // id and HMAC only; no plaintext, key, cipher, or generic decrypt endpoint
 }
 synchronized void cancel(){pending.clear();}
 private static void enabled()throws GeneralSecurityException{if(!ENABLED)throw denied();}
 private static GeneralSecurityException denied(){return new GeneralSecurityException("STANDALONE_NATIVE_CHALLENGE_DISABLED_OR_NOT_ADMITTED");}
 record Entry(StandaloneNativeAdmission.Pin route,String requestId,long validUntilMs){}
 static final class Pending {
  private Entry current;
  void arm(StandaloneNativeAdmission.Pin route,String id,long now,long expiry)throws GeneralSecurityException {
   if(route==null||!route.paid()||id==null||!id.matches("[A-Za-z0-9_.-]{1,100}")||now<=0||expiry<=now||expiry-now>300000)throw denied();
   if(current!=null&&current.validUntilMs()>now)throw denied();
   current=new Entry(route,id,expiry);
  }
  Entry require(StandaloneNativeAdmission.Pin route,long now)throws GeneralSecurityException {
   if(current==null||now<1||now>=current.validUntilMs()||current.route()!=route)throw denied();
   return current;
  }
  void consume(Entry exact)throws GeneralSecurityException{if(exact==null||current!=exact)throw denied();clear();}
  void clear(){current=null;}
 }
}
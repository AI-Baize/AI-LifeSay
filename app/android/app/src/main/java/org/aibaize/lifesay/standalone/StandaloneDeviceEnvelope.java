package org.aibaize.lifesay.standalone;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.MGF1ParameterSpec;
import java.security.spec.PSSParameterSpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.PSource;
import javax.crypto.spec.SecretKeySpec;

/** Compatible v1 temporary / v2 permanent codec. Call only with route and signer objects compiled into the native app. */
final class StandaloneDeviceEnvelope {
  static final String MANIFEST = "standalone-media-manifest";
  static final String GRANT = "standalone-device-grant";
  static final String WRAP = "standalone-device-wrap";
  static final String GRANT_PERMANENT = "standalone-device-grant-v2";
  static final String WRAP_PERMANENT = "standalone-device-wrap-v2";
  private static final String HASH = "[a-f0-9]{64}";
  private static final String ID = "[A-Za-z0-9_.-]{1,100}";
  private static final Pattern GRANT_WIRE = Pattern.compile(
    "\\{\"profile\":\"lifesay-standalone-device-grant-v1\",\"project\":\"aienglish\",\"appId\":\"org.aibaize.lifesay\",\"scope\":\"("+ID+")\",\"version\":\"("+ID+")\",\"manifestHash\":\"("+HASH+")\",\"entitlement\":\"("+ID+")\",\"deviceKeyDigest\":\"("+HASH+")\",\"notBeforeMs\":([1-9][0-9]{0,15}),\"expiresAtMs\":([1-9][0-9]{0,15})\\}");
  private static final Pattern WRAP_WIRE = Pattern.compile(
    "\\{\"profile\":\"lifesay-standalone-device-wrap-v1\",\"scope\":\"("+ID+")\",\"version\":\"("+ID+")\",\"manifestHash\":\"("+HASH+")\",\"archiveHash\":\"("+HASH+")\",\"grantHash\":\"("+HASH+")\",\"deviceKeyDigest\":\"("+HASH+")\",\"wrappedKeyB64\":\"([A-Za-z0-9+/]{340,684}={0,2})\"\\}");
  private static final Pattern GRANT_PERMANENT_WIRE = Pattern.compile(
    "\\{\"profile\":\"lifesay-standalone-device-grant-v2\",\"project\":\"aienglish\",\"appId\":\"org.aibaize.lifesay\",\"scope\":\"("+ID+")\",\"version\":\"("+ID+")\",\"manifestHash\":\"("+HASH+")\",\"entitlement\":\"("+ID+")\",\"deviceKeyDigest\":\"("+HASH+")\",\"perpetual\":true,\"issuedAtMs\":([1-9][0-9]{0,15})\\}");
  private static final Pattern WRAP_PERMANENT_WIRE = Pattern.compile(
    "\\{\"profile\":\"lifesay-standalone-device-wrap-v2\",\"scope\":\"("+ID+")\",\"version\":\"("+ID+")\",\"manifestHash\":\"("+HASH+")\",\"archiveHash\":\"("+HASH+")\",\"grantHash\":\"("+HASH+")\",\"deviceKeyDigest\":\"("+HASH+")\",\"wrappedKeyB64\":\"([A-Za-z0-9+/]{340,684}={0,2})\"\\}");
  record Route(String scope,String version,String manifestHash,String archiveHash,String entitlement,PublicKey grantSigner,PublicKey wrapSigner) {}
  interface Device {
    String spkiHash() throws GeneralSecurityException;
    byte[] unwrap(byte[] ciphertext) throws GeneralSecurityException;
  }
  static final class Lease implements AutoCloseable {
    final long expiresAt; final boolean perpetual; private final String manifestHash; private final byte[] key; private boolean closed;
    Lease(long expiresAt,boolean perpetual,String manifestHash,byte[] key){this.expiresAt=expiresAt;this.perpetual=perpetual;this.manifestHash=manifestHash;this.key=key;}
    boolean expired(long now){return !perpetual&&expiresAt<=now;}
    @Override public synchronized void close(){ Arrays.fill(key,(byte)0); closed=true; }
  }
  static Lease verifyThenUnwrap(Route pin,byte[] grant,byte[] grantSignature,byte[] wrap,byte[] wrapSignature,Device device,long now) throws GeneralSecurityException {
    if(pin==null||device==null||now<=0||grant==null||wrap==null||grant.length>4096||wrap.length>4096)throw denied();
    // Recognize only exact canonical wire formats; the version selects a distinct signature domain.
    String grantText=new String(grant,StandardCharsets.US_ASCII), wrapText=new String(wrap,StandardCharsets.US_ASCII);
    Matcher p=GRANT_PERMANENT_WIRE.matcher(grantText);
    boolean permanent=p.matches();
    Matcher g=permanent?p:GRANT_WIRE.matcher(grantText);
    Matcher w=(permanent?WRAP_PERMANENT_WIRE:WRAP_WIRE).matcher(wrapText);
    if(!g.matches()||!w.matches())throw denied();
    verify(permanent?GRANT_PERMANENT:GRANT,pin.grantSigner,grant,grantSignature);
    verify(permanent?WRAP_PERMANENT:WRAP,pin.wrapSigner,wrap,wrapSignature);
    String hash=device.spkiHash();
    if(!g.group(1).equals(pin.scope)||!g.group(2).equals(pin.version)||!g.group(3).equals(pin.manifestHash)||
       !g.group(4).equals(pin.entitlement)||!g.group(5).equals(hash)||
       !w.group(1).equals(pin.scope)||!w.group(2).equals(pin.version)||!w.group(3).equals(pin.manifestHash)||
       !w.group(4).equals(pin.archiveHash)||!w.group(5).equals(digest(grant))||!w.group(6).equals(hash))throw denied();
    long before=Long.parseLong(g.group(6));
    // A permanent grant carries no expiry on the wire. MAX_VALUE is only an internal lease lifetime.
    long expiration=permanent?Long.MAX_VALUE:Long.parseLong(g.group(7));
    if(before>now||before>9007199254740991L||(!permanent&&(expiration<=now||expiration>9007199254740991L)))throw denied();
    byte[] encoded=null, key=null;
    try {
      encoded=Base64.getDecoder().decode(w.group(7));
      if(encoded.length!=256||!Base64.getEncoder().encodeToString(encoded).equals(w.group(7)))throw denied();
      key=device.unwrap(encoded);
      if(key==null||key.length!=32)throw denied();
      Lease lease=new Lease(expiration,permanent,pin.manifestHash,key);key=null;return lease;
    } catch(IllegalArgumentException e){throw denied();}
    finally {if(encoded!=null)Arrays.fill(encoded,(byte)0);if(key!=null)Arrays.fill(key,(byte)0);}
  }
  static byte[] unwrapInDevice(Key privateKey,byte[] wrapped) throws GeneralSecurityException {
    Cipher c=Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
    c.init(Cipher.DECRYPT_MODE,privateKey,new OAEPParameterSpec("SHA-256","MGF1",MGF1ParameterSpec.SHA1,PSource.PSpecified.DEFAULT));
    return c.doFinal(wrapped);
  }
  static byte[] openAsset(Lease lease, String manifestHash,String path,byte[] sealed,long now) throws GeneralSecurityException {
    if(lease==null)throw denied();
    synchronized(lease){
    if(lease.closed||lease.expired(now)||!lease.manifestHash.equals(manifestHash)||
       !Pattern.matches("media/[A-Za-z0-9_-]+\\.(?:wav|webp)",path)||sealed==null||sealed.length<=28||sealed.length>16*1024*1024+28)throw denied();
    Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE,new SecretKeySpec(lease.key,"AES"),new GCMParameterSpec(128,sealed,0,12));
    c.updateAAD(utf8("standalone-media-asset-v1\0"+manifestHash+"\0"+path));
    return c.doFinal(sealed,12,sealed.length-12);
    }
  }
  static void verify(String domain,PublicKey key,byte[] body,byte[] sig) throws GeneralSecurityException {
    if(key==null||body==null||sig==null||sig.length<256||sig.length>512)throw denied();
    Signature v=Signature.getInstance("SHA256withRSA/PSS");
    v.setParameter(new PSSParameterSpec("SHA-256","MGF1",MGF1ParameterSpec.SHA256,32,1));
    v.initVerify(key);v.update(utf8(domain+"\0"));v.update(body);
    if(!v.verify(sig))throw denied();
  }
  static String digest(byte[] bytes) throws GeneralSecurityException {
    byte[] out=MessageDigest.getInstance("SHA-256").digest(bytes);StringBuilder s=new StringBuilder(64);
    for(byte x:out){s.append(Character.forDigit((x>>>4)&15,16)).append(Character.forDigit(x&15,16));}return s.toString();
  }
  static byte[] utf8(String s){return s.getBytes(StandardCharsets.UTF_8);}
  private static GeneralSecurityException denied(){return new GeneralSecurityException("STANDALONE_ENVELOPE_NOT_ADMITTED");}
}

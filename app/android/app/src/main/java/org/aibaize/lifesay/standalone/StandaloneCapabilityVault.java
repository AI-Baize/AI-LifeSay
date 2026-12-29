
package org.aibaize.lifesay.standalone;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

/** Private process-only handles. No Android bridge can supply a VerifiedPackage or a plaintext source. */
final class StandaloneCapabilityVault {
  interface Clock { long millis(); }
  interface VerifiedSource {
    String archiveDigest();
    byte[] readVerifiedPlaintext(String manifestRelativePath) throws Exception;
    void close();
  }
  static final int MAX_ASSET_BYTES=16*1024*1024;
  private static final long MAX_SESSION_MS=10*60*1000L;
  private static final Pattern DIGEST=Pattern.compile("[a-f0-9]{64}");
  private static final Pattern PATH=Pattern.compile("media/[A-Za-z0-9_-]+\\.(wav|webp)");
  private static final SecureRandom RANDOM=new SecureRandom();
  static final class Asset {
    final String mime,digest;
    final int size;
    Asset(String mime,String digest,int size) {this.mime=mime;this.digest=digest;this.size=size;}
  }
  // Future native verifier must construct these facts only from signed catalog and device grant.
  static final class VerifiedPackage {
    final String catalogDigest,archiveDigest,deviceDigest;
    final boolean paid;
    final long notAfter;
    final Map<String,Asset> assets;
    final VerifiedSource source;
    VerifiedPackage(String catalogDigest,String archiveDigest,String deviceDigest,boolean paid,
        long notAfter,Map<String,Asset> assets,VerifiedSource source) {
      this.catalogDigest=catalogDigest;this.archiveDigest=archiveDigest;this.deviceDigest=deviceDigest;
      this.paid=paid;this.notAfter=notAfter;this.assets=Collections.unmodifiableMap(new LinkedHashMap<>(assets));this.source=source;
    }
  }
  private static final class Session {
    final VerifiedPackage pack;final long expiry;
    Session(VerifiedPackage pack,long expiry){this.pack=pack;this.expiry=expiry;}
  }
  private final Clock clock, elapsed;
  // At most one live archive per standalone player, to avoid cross-scope handle reuse.
  private final Map<String,Session> sessions=new LinkedHashMap<>();
  StandaloneCapabilityVault(Clock clock,Clock elapsed){this.clock=clock;this.elapsed=elapsed;}
  synchronized String open(VerifiedPackage p,String currentDeviceDigest) {
    long now=clock.millis();
    if(p==null||p.source==null||p.notAfter<=now||!hash(p.catalogDigest)||!hash(p.archiveDigest)||
      !p.archiveDigest.equals(p.source.archiveDigest())||p.assets.isEmpty()||p.assets.size()>400||
      (p.paid?!(hash(p.deviceDigest)&&p.deviceDigest.equals(currentDeviceDigest)):p.deviceDigest!=null))
      throw denied();
    for(Map.Entry<String,Asset> e:p.assets.entrySet()){
      Asset a=e.getValue();String path=e.getKey();
      if(!isPath(path)||a==null||!hash(a.digest)||a.size<1||a.size>MAX_ASSET_BYTES||
          !Objects.equals(a.mime,path.endsWith(".wav")?"audio/wav":"image/webp"))throw denied();
    }
    clear();
    byte[] random=new byte[24];RANDOM.nextBytes(random);String handle=hex(random);Arrays.fill(random,(byte)0);
    sessions.put(handle,new Session(p,p.notAfter==Long.MAX_VALUE?Long.MAX_VALUE:elapsed.millis()+Math.min(p.notAfter-now,MAX_SESSION_MS)));return handle;
  }
  synchronized byte[] read(String handle,String expectedCatalogDigest,String path,boolean audioOnly) throws Exception {
    Session s=session(handle,expectedCatalogDigest);Asset a=isPath(path)?s.pack.assets.get(path):null;
    if(a==null||(audioOnly&&!"audio/wav".equals(a.mime)))throw denied();
    byte[] bytes=s.pack.source.readVerifiedPlaintext(path);
    // Compare after the private read. Close the session on mutation and do not publish bytes.
    if(bytes==null||bytes.length!=a.size||!a.digest.equals(sha256(bytes))||(clock.millis()>=s.pack.notAfter||elapsed.millis()>=s.expiry)){
      if(bytes!=null)Arrays.fill(bytes,(byte)0);
      close(handle);throw denied();
    }
    return bytes;
  }
  synchronized boolean valid(String handle,String catalogDigest) {
    try {session(handle,catalogDigest);return true;}catch(SecurityException x){return false;}
  }
  synchronized void close(String handle){Session removed=sessions.remove(handle);if(removed!=null)removed.pack.source.close();}
  synchronized void clear(){for(Session s:sessions.values())s.pack.source.close();sessions.clear();}
  private Session session(String handle,String digest){
    Session s=handle==null?null:sessions.get(handle);
    if(s==null||!Objects.equals(s.pack.catalogDigest,digest))throw denied();
    if((clock.millis()>=s.pack.notAfter||elapsed.millis()>=s.expiry)){close(handle);throw denied();}
    return s;
  }
  private static boolean isPath(String x){return x!=null&&PATH.matcher(x).matches();}
  private static boolean hash(String x){return x!=null&&DIGEST.matcher(x).matches();}
  static String sha256(byte[] bytes) throws Exception {return hex(MessageDigest.getInstance("SHA-256").digest(bytes));}
  private static String hex(byte[] data){
    char[] t="0123456789abcdef".toCharArray(),r=new char[data.length*2];int i=0;
    for(byte b:data){r[i++]=t[(b>>>4)&15];r[i++]=t[b&15];}return new String(r);
  }
  private static SecurityException denied(){return new SecurityException("STANDALONE_NATIVE_NOT_ADMITTED");}
}

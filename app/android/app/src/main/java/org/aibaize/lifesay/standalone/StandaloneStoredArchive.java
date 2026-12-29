package org.aibaize.lifesay.standalone;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.PublicKey;
import java.util.*;
import java.util.regex.Pattern;
import java.util.zip.CRC32;

/** Native byte gate: exact pinned archive, bounded STORED entries, raw signed manifest. No extraction to disk. */
final class StandaloneStoredArchive {
  private static final Pattern NAME=Pattern.compile("(?:manifest\\.json|signature\\.bin|media/[A-Za-z0-9_-]+\\.(?:wav|webp)(?:\\.sealed)?)");
  private record FilePart(int header,int start,int len,long crc,int flags){}
  private final byte[] bytes;
  private final Map<String,FilePart> parts;
  private StandaloneStoredArchive(byte[] bytes, Map<String,FilePart> parts){this.bytes=bytes;this.parts=parts;}
  static StandaloneStoredArchive admit(byte[] data,String archiveHash,String manifestHash,PublicKey signer)throws GeneralSecurityException,IOException {
    if(data==null||data.length<64||data.length>80*1024*1024)throw denied();
    byte[] bytes=data.clone();
    if(!StandaloneDeviceEnvelope.digest(bytes).equals(archiveHash))throw denied();
    ByteBuffer b=ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
    int end=bytes.length-22;
    if(b.getInt(end)!=0x06054b50||u16(b,end+4)!=0||u16(b,end+6)!=0||u16(b,end+20)!=0)throw denied();
    int count=u16(b,end+10),central=b.getInt(end+16),centralSize=b.getInt(end+12);
    if(count<3||count>402||u16(b,end+8)!=count||central<30||central>end||centralSize!=end-central)throw denied();
    Map<String,FilePart> a=new LinkedHashMap<>();int cursor=0;
    while(cursor<central){
      int h=cursor;
      if(h>central-30||b.getInt(h)!=0x04034b50||u16(b,h+8)!=0||u16(b,h+28)!=0)throw denied();
      int flags=u16(b,h+6),len=b.getInt(h+18),n=u16(b,h+26),start=h+30+n;
      if((flags&~0x800)!=0||len<1||len>16*1024*1024+28||len!=b.getInt(h+22)||n<1||n>120||start>central||len>central-start)throw denied();
      String name=name(bytes,h+30,n);
      long crc=u32(b,h+14);
      CRC32 c=new CRC32();c.update(bytes,start,len);
      if(c.getValue()!=crc||a.putIfAbsent(name,new FilePart(h,start,len,crc,flags))!=null)throw denied();
      cursor=start+len;
    }
    if(a.size()!=count)throw denied();
    Set<String> seen=new HashSet<>();
    for(int i=0;i<count;i++){
      int h=cursor;
      if(h>end-46||b.getInt(h)!=0x02014b50||u16(b,h+10)!=0||u16(b,h+30)!=0||u16(b,h+32)!=0||u16(b,h+34)!=0)throw denied();
      int n=u16(b,h+28),s=h+46;
      if(n<1||n>120||n>end-s)throw denied();
      String name=name(bytes,s,n);FilePart f=a.get(name);
      if(f==null||!seen.add(name)||f.header!=b.getInt(h+42)||f.flags!=u16(b,h+8)||f.len!=b.getInt(h+20)||f.len!=b.getInt(h+24)||f.crc!=u32(b,h+16))throw denied();
      cursor=s+n;
    }
    if(cursor!=end)throw denied();
    StandaloneStoredArchive archive=new StandaloneStoredArchive(bytes,Collections.unmodifiableMap(a));
    byte[] manifest=archive.take("manifest.json",1024*1024);
    if(!StandaloneDeviceEnvelope.digest(manifest).equals(manifestHash))throw denied();
    StandaloneDeviceEnvelope.verify(StandaloneDeviceEnvelope.MANIFEST,signer,manifest,archive.take("signature.bin",512));
    return archive;
  }
  byte[] manifest()throws IOException{return take("manifest.json",1024*1024);}
  byte[] media(String path,boolean paid)throws IOException{
    if(path==null||!path.matches("media/[A-Za-z0-9_-]+\\.(?:wav|webp)"))throw denied();
    return take(path+(paid?".sealed":""),16*1024*1024+(paid?28:0));
  }
  void requireExactPaths(Set<String> resources,boolean paid)throws IOException{
    Set<String> expected=new HashSet<>();expected.add("manifest.json");expected.add("signature.bin");
    for(String path:resources){
      if(!path.matches("media/[A-Za-z0-9_-]+\\.(?:wav|webp)"))throw denied();
      expected.add(path+(paid?".sealed":""));
    }
    if(!parts.keySet().equals(expected))throw denied();
  }
  private byte[] take(String name,int max)throws IOException{
    FilePart f=parts.get(name);if(f==null||f.len>max)throw denied();
    return Arrays.copyOfRange(bytes,f.start,f.start+f.len);
  }
  private static String name(byte[] data,int at,int n)throws IOException {
    String x=new String(data,at,n,StandardCharsets.US_ASCII);if(!NAME.matcher(x).matches())throw denied();return x;
  }
  private static int u16(ByteBuffer b,int at){return Short.toUnsignedInt(b.getShort(at));}
  private static long u32(ByteBuffer b,int at){return Integer.toUnsignedLong(b.getInt(at));}
  private static IOException denied(){return new IOException("STANDALONE_ARCHIVE_NOT_ADMITTED");}
}

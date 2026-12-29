package org.aibaize.lifesay.standalone;

import android.content.Context;
import android.util.AtomicFile;
import java.io.*;
import java.security.GeneralSecurityException;
import java.util.Arrays;

/** Private atomic persistence of verified ciphertext package and signed ticket only. */
final class StandaloneFormalArchiveStore {
 private static final int MAGIC=0x4c535232, MAX_ARCHIVE=80*1024*1024;
 private final File root;
 record Stored(byte[] archive,StandaloneNativeAdmission.Ticket ticket){}
 StandaloneFormalArchiveStore(Context app)throws IOException{
   root=new File(app.getNoBackupFilesDir(),"standalone-formal-v2");
   if(!root.isDirectory()&&!root.mkdirs())throw new IOException("FORMAL_STORE_UNAVAILABLE");
 }
 private AtomicFile file(StandaloneNativeAdmission.Pin pin)throws IOException{
   if(pin==null||StandaloneReleasePins.exact(pin.archiveHash())!=pin||!pin.archiveHash().matches("[a-f0-9]{64}"))throw new IOException("FORMAL_ROUTE_INVALID");
   return new AtomicFile(new File(root,pin.archiveHash()+".pkg"));
 }
 private static void requireShape(StandaloneNativeAdmission.Pin pin,byte[] archive,StandaloneNativeAdmission.Ticket ticket)throws Exception{
   if(archive==null||archive.length<1||archive.length>MAX_ARCHIVE||!StandaloneDeviceEnvelope.digest(archive).equals(pin.archiveHash())||(pin.paid()!=(ticket!=null)))throw new GeneralSecurityException("FORMAL_STORE_MISMATCH");
 }
 // Only call after full signature, manifest, media, device and ticket admission succeeds.
 synchronized void saveAdmitted(StandaloneNativeAdmission.Pin pin,byte[] archive,StandaloneNativeAdmission.Ticket ticket)throws Exception{
   requireShape(pin,archive,ticket);
   AtomicFile target=file(pin);FileOutputStream out=target.startWrite();
   try{
     DataOutputStream d=new DataOutputStream(out);d.writeInt(MAGIC);d.writeInt(archive.length);d.write(archive);d.writeBoolean(ticket!=null);
     if(ticket!=null){write(d,ticket.grant(),4096);write(d,ticket.grantSignature(),512);write(d,ticket.wrap(),4096);write(d,ticket.wrapSignature(),512);}
     d.flush();target.finishWrite(out);
   }catch(Exception e){target.failWrite(out);throw e;}
 }
 // The returned data are NOT admitted. Call the native verifier again before any use.
 synchronized Stored loadUntrusted(StandaloneNativeAdmission.Pin pin)throws Exception{
   try(DataInputStream d=new DataInputStream(new BufferedInputStream(file(pin).openRead()))){
     if(d.readInt()!=MAGIC)throw new IOException("FORMAL_STORE_INVALID");
     byte[] archive=read(d,MAX_ARCHIVE);boolean paid=d.readBoolean();
     if(paid!=pin.paid())throw new IOException("FORMAL_STORE_INVALID");
     StandaloneNativeAdmission.Ticket t=paid?new StandaloneNativeAdmission.Ticket(read(d,4096),read(d,512),read(d,4096),read(d,512)):null;
     if(d.read()!=-1)throw new IOException("FORMAL_STORE_INVALID");
     requireShape(pin,archive,t);return new Stored(archive,t);
   }
 }
 synchronized boolean hasCandidate(StandaloneNativeAdmission.Pin pin)throws IOException{return file(pin).getBaseFile().isFile();}
 private static void write(DataOutputStream d,byte[] b,int max)throws IOException{if(b==null||b.length<1||b.length>max)throw new IOException("FORMAL_STORE_INVALID");d.writeInt(b.length);d.write(b);}
 private static byte[] read(DataInputStream d,int max)throws IOException{int n=d.readInt();if(n<1||n>max)throw new IOException("FORMAL_STORE_INVALID");byte[] b=new byte[n];d.readFully(b);return b;}
}
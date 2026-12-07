package org.aibaize.lifesay;

import android.content.Context;
import android.media.MediaDataSource;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Device-local playback snapshots of already validated course audio. No decrypted files. */
final class ScheduledAudio {
    private static final String KEY = "lifesay-scheduled-audio-v1";
    private static final int MAX_CLIP = 8 * 1024 * 1024;
    private static final int MAX_CLIPS = 500;
    private static final long MAX_STORAGE = 384L * 1024 * 1024;
    private static final String ERROR = "定时音频未准备好，请重新保存计划。";

    static boolean valid(String cache) { return cache != null && cache.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"); }
    private static File root(Context c) { return new File(c.getNoBackupFilesDir(), "scheduled-audio-v1"); }
    private static File folder(Context c,String cache,int scene) throws IOException {
        if (!valid(cache) || scene < 0 || scene >= 250) throw new IOException(ERROR);
        return new File(new File(root(c),cache),Integer.toString(scene));
    }
    private static File clip(Context c,String cache,int scene,int line) throws IOException {
        if (line < 0 || line >= MAX_CLIPS) throw new IOException(ERROR);
        return new File(folder(c,cache,scene),line+".gcm");
    }
    private static synchronized SecretKey key(boolean create) throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey)store.getKey(KEY,null);
        if (!create) throw new IOException(ERROR);
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return gen.generateKey();
    }
    private static byte[] aad(String cache,int scene,int line) {
        return (cache+"/"+scene+"/"+line).getBytes(StandardCharsets.UTF_8);
    }
    private static long size(File f) {
        if (f.isFile()) return f.length();
        long n=0;
        File[] files=f.listFiles();
        if (files!=null) for(File child:files) n+=size(child);
        return n;
    }
    static synchronized void put(Context c,String cache,int scene,int line,String encoded) throws Exception {
        if (encoded==null || encoded.length()>MAX_CLIP*4L/3+8) throw new IOException("单条定时音频过大。");
        File dst=clip(c,cache,scene,line), dir=dst.getParentFile();
        if ((!dir.isDirectory() && !dir.mkdirs()) || dst.exists()) throw new IOException(ERROR);
        byte[] plain=Base64.decode(encoded,Base64.NO_WRAP);
        File temp=new File(dir,line+".part");
        try {
            if (plain.length<3 || plain.length>MAX_CLIP || size(root(c))+plain.length>MAX_STORAGE)
                throw new IOException("定时音频超过本机暂存空间，请减少场景。");
            Cipher cy=Cipher.getInstance("AES/GCM/NoPadding");
            cy.init(Cipher.ENCRYPT_MODE,key(true));
            cy.updateAAD(aad(cache,scene,line));
            byte[] iv=cy.getIV();
            if (iv.length!=12) throw new IOException(ERROR);
            try (FileOutputStream out=new FileOutputStream(temp)) {
                out.write(iv);
                out.write(cy.doFinal(plain));
            }
            if (!temp.renameTo(dst)) throw new IOException(ERROR);
        } finally { Arrays.fill(plain,(byte)0); temp.delete(); }
    }
    static int lines(Context c,String cache,int scene) throws IOException {
        File folder=folder(c,cache,scene);
        File[] files=folder.listFiles((dir,name)->name.endsWith(".gcm"));
        if(files==null || files.length<1 || files.length>MAX_CLIPS) throw new IOException(ERROR);
        for(int i=0;i<files.length;i++) if(!clip(c,cache,scene,i).isFile()) throw new IOException(ERROR);
        return files.length;
    }
    static boolean isReferenced(JSONArray plans,String cache) {
        for(int i=0;i<plans.length();i++) {
            JSONObject plan=plans.optJSONObject(i);
            if (plan!=null && cache.equals(plan.optString("audioCache"))) return true;
        }
        return false;
    }
    private static void delete(File f) {
        File[] files=f.listFiles();
        if(files!=null) for(File child:files) delete(child);
        f.delete();
    }
    static synchronized void discard(Context c,String cache) {
        if (valid(cache) && !isReferenced(ListeningAlarms.plans(c),cache)) delete(new File(root(c),cache));
    }
    static synchronized void cleanInactive(Context c) {
        File[] folders=root(c).listFiles();
        long cutoff=System.currentTimeMillis()-48L*60*60*1000;
        if(folders!=null) for(File f:folders) {
            if(f.lastModified()<cutoff) discard(c,f.getName());
        }
    }
    static MediaDataSource source(Context c,String cache,int scene,int line) throws Exception {
        File f=clip(c,cache,scene,line);
        int length=(int)f.length();
        if (length<31 || length>MAX_CLIP+28) throw new IOException(ERROR);
        byte[] encrypted=new byte[length];
        try (DataInputStream in=new DataInputStream(new FileInputStream(f))) { in.readFully(encrypted); }
        Cipher cy=Cipher.getInstance("AES/GCM/NoPadding");
        cy.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,encrypted,0,12));
        cy.updateAAD(aad(cache,scene,line));
        return new MemorySource(cy.doFinal(encrypted,12,length-12));
    }
    private static final class MemorySource extends MediaDataSource {
        private byte[] data;
        MemorySource(byte[] data) { this.data=data; }
        @Override public synchronized int readAt(long position,byte[] buffer,int offset,int size) {
            if (data==null || position<0 || position>=data.length) return -1;
            int n=Math.min(size,data.length-(int)position);
            System.arraycopy(data,(int)position,buffer,offset,n);
            return n;
        }
        @Override public synchronized long getSize() { return data==null ? 0 : data.length; }
        @Override public synchronized void close() { if (data!=null) { Arrays.fill(data,(byte)0); data=null; } }
    }
}

package org.aibaize.lifesay.standalone;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.util.*;
import java.util.regex.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Native-only isolated proof candidate. Do not expose a generic Keystore decrypt bridge. */
final class StandaloneDeviceProof {
 private static final String DOMAIN="lifesay-standalone-device-challenge-v1";
 private static final String HEX="[a-f0-9]{64}", ID="[A-Za-z0-9_.-]{1,100}", NUM="[1-9][0-9]{0,15}";
 private static final Pattern WIRE=Pattern.compile("\\[\""+DOMAIN+"\",\"aienglish\",\"org\\.aibaize\\.lifesay\",\"("+ID+")\",\"("+ID+")\",\"("+HEX+")\",\"("+HEX+")\",\"("+ID+")\",\"("+HEX+")\",("+NUM+"),("+NUM+"),("+NUM+"),\"([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\"\\]");
 record Input(String context,String ciphertext,String signature) {}
 record Expected(String scope,String version,String manifestHash,String archiveHash,String requestId,int appCode,int minAppCode) {}
 record Assertion(String id,String proof) {
  String toIssuerJson(){return "{\"id\":\""+id+"\",\"proof\":\""+proof+"\"}";}
 }
 static Assertion answer(Input input,Expected expected,PublicKey signer,String signerSha256,
                         StandaloneDeviceEnvelope.Device device,long now)throws GeneralSecurityException {
  if(input==null||expected==null||device==null||!(signer instanceof RSAPublicKey rsa)||rsa.getModulus().bitLength()!=2048||
    !StandaloneDeviceEnvelope.digest(signer.getEncoded()).equals(signerSha256)||now<=0||now>9007199254740991L)throw denied();
  byte[] context=decode(input.context(),1,2048),ct=decode(input.ciphertext(),256,256),sig=decode(input.signature(),256,256);
  byte[] message=Arrays.copyOf(context,context.length+256);
  System.arraycopy(ct,0,message,context.length,256);
  StandaloneDeviceEnvelope.verify(DOMAIN,signer,message,sig);
  for(byte x:context) if(x<32||x>126)throw denied();
  Matcher m=WIRE.matcher(new String(context,StandardCharsets.US_ASCII));
  if(!m.matches()||!m.group(1).equals(expected.scope())||!m.group(2).equals(expected.version())||
      !m.group(3).equals(expected.manifestHash())||!m.group(4).equals(expected.archiveHash())||!m.group(5).equals(expected.requestId()))throw denied();
  long appCode=Long.parseLong(m.group(7)),issued=Long.parseLong(m.group(8)),expiry=Long.parseLong(m.group(9));
  if(appCode!=expected.appCode()||appCode<expected.minAppCode()||issued>now||expiry<=now||
      expiry>9007199254740991L||expiry-issued>300000||!m.group(6).equals(device.spkiHash()))throw denied();
  byte[] nonce=null,proof=null;
  try{
   nonce=device.unwrap(ct);
   if(nonce==null||nonce.length!=32)throw denied();
   Mac mac=Mac.getInstance("HmacSHA256");
   mac.init(new SecretKeySpec(nonce,"HmacSHA256"));
   mac.update(StandaloneDeviceEnvelope.utf8("lifesay-standalone-device-proof-v1\0"));
   proof=mac.doFinal(context);
   return new Assertion(m.group(10),Base64.getEncoder().encodeToString(proof));
  }finally{if(nonce!=null)Arrays.fill(nonce,(byte)0);if(proof!=null)Arrays.fill(proof,(byte)0);}
 }
 private static byte[] decode(String s,int min,int max)throws GeneralSecurityException{
  if(s==null||s.length()>4*((max+2)/3))throw denied();
  try{
   byte[] b=Base64.getDecoder().decode(s);
   if(b.length<min||b.length>max||!Base64.getEncoder().encodeToString(b).equals(s))throw denied();
   return b;
  }catch(IllegalArgumentException e){throw denied();}
 }
 private static GeneralSecurityException denied(){return new GeneralSecurityException("STANDALONE_DEVICE_CHALLENGE_NOT_ADMITTED");}
}
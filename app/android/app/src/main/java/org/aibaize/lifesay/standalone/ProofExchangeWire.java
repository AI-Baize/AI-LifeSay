package org.aibaize.lifesay.standalone;
import java.security.GeneralSecurityException; import java.nio.charset.StandardCharsets; import java.util.regex.*; final class ProofExchangeWire { private static final int MAX=8192;
 private static final String B64="([A-Za-z0-9+/]+={0,2})", W="[ \\t\\r\\n]*";
 private static final Pattern CHALLENGE=Pattern.compile(W+"\\{"+W+"\"status\""+W+":"+W+"\"CHALLENGE_READY\""+W+","+W+
   "\"context\""+W+":"+W+"\""+B64+"\""+W+","+W+"\"ciphertext\""+W+":"+W+"\""+B64+"\""+W+","+W+
   "\"signature\""+W+":"+W+"\""+B64+"\""+W+"\\}"+W);
 static StandaloneDeviceProof.Input parseChallenge(byte[] bytes)throws GeneralSecurityException{
  if(bytes==null||bytes.length<1||bytes.length>MAX)throw denied();
  for(byte b:bytes)if(b<9||b>126||(b>13&&b<32)||b==11||b==12)throw denied();
  Matcher m=CHALLENGE.matcher(new String(bytes,StandardCharsets.US_ASCII));if(!m.matches())throw denied();
  if(m.group(1).length()>2732||m.group(2).length()!=344||m.group(3).length()!=344)throw denied();
  return new StandaloneDeviceProof.Input(m.group(1),m.group(2),m.group(3));
 }
private static GeneralSecurityException denied(){return new GeneralSecurityException("STANDALONE_EXCHANGE_FILE_NOT_ADMITTED");}}
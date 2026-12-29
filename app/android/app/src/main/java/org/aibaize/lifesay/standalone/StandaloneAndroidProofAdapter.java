package org.aibaize.lifesay.standalone;
import android.content.Context;
import java.security.*;

/** Called by a native-only coordinator with a validated, outstanding device request ID and immutable challenge SPKI. */
final class StandaloneAndroidProofAdapter {
 static StandaloneDeviceProof.Assertion answer(Context app,StandaloneNativeAdmission.Pin route,
   String outstandingNativeRequestId,PublicKey trustedChallengeSigner,String pinnedChallengeSpkiSha256,
   StandaloneDeviceProof.Input signedChallenge)throws GeneralSecurityException {
  if(route==null||!route.paid())throw new GeneralSecurityException("NO_PAID_DEVICE_PROOF_ROUTE");
  String pinnedArchive=route.archiveHash();
  if(StandaloneReleasePins.exact(pinnedArchive)!=route)throw new GeneralSecurityException("NO_PINNED_DEVICE_PROOF_ROUTE");
  StandaloneAndroidFormalDevice device=new StandaloneAndroidFormalDevice(app,route.minCode());
  int code=device.verifiedAppVersion();
  return StandaloneDeviceProof.answer(signedChallenge,
    new StandaloneDeviceProof.Expected(route.scope(),route.version(),route.manifestHash(),pinnedArchive,outstandingNativeRequestId,code,route.minCode()),
    trustedChallengeSigner,pinnedChallengeSpkiSha256,device,System.currentTimeMillis());
 }
}
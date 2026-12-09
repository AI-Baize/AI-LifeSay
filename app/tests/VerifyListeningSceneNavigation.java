package org.aibaize.lifesay;
public class VerifyListeningSceneNavigation {
  static void check(int expected,int[] queue,int cursor,int direction,boolean loop) {
    int actual=ListeningSceneNavigation.target(queue.length,cursor,direction,loop,i->queue[i]);
    if (actual!=expected) throw new AssertionError("expected="+expected+", actual="+actual);
  }
  public static void main(String[] args) {
    int[] q={0,0,0,2,2,4,4};
    check(3,q,1,1,false);check(0,q,4,-1,false);check(3,q,6,-1,false);
    check(-1,q,1,-1,false);check(-1,q,6,1,false);
    check(0,q,6,1,true);check(5,q,0,-1,true);check(5,q,1,-1,true);
    check(-1,new int[]{0,0,0},1,1,true);check(-1,new int[]{0},0,-1,false);
    check(-1,new int[]{},0,1,true);check(-1,q,0,0,true);
    System.out.println("12 scene-transport assertions passed");
  }
}
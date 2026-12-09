package org.aibaize.lifesay;

import java.util.function.IntUnaryOperator;

final class ListeningSceneNavigation {
    private ListeningSceneNavigation() {}

    /** Returns a different scene's first playable track, or -1 at the boundary. */
    static int target(int size, int cursor, int direction, boolean wrap, IntUnaryOperator sceneAt) {
        if (cursor < 0 || cursor >= size || (direction != -1 && direction != 1)) return -1;
        int current=sceneAt.applyAsInt(cursor);
        for (int step=1; step<size; step++) {
            int candidate=cursor + step*direction;
            if (!wrap && (candidate<0 || candidate>=size)) return -1;
            candidate=Math.floorMod(candidate,size);
            int next=sceneAt.applyAsInt(candidate);
            if (next == current) continue;
            while (candidate>0 && sceneAt.applyAsInt(candidate-1)==next) candidate--;
            return candidate;
        }
        return -1;
    }
}

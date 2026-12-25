package com.japhy.demo.analysis.infrastructure.ai;

/** Only classification codes cross the SDK boundary. Never retain vendor exceptions or response bodies. */
final class ModelFailure extends RuntimeException {
    ModelFailure(String code) { super(code, null, false, false); }
}

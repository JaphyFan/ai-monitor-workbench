package com.japhy.demo.analysis.infrastructure.ai;

import org.springframework.ai.chat.model.ChatModel;

interface AiProtocolAdapter {
    String protocol();
    ChatModel create(AiModelProperties settings, String schema);
}

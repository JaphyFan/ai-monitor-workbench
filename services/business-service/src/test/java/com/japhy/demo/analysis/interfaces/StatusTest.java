package com.japhy.demo.analysis.interfaces;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.application.ReplayService;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;

class StatusTest {
    @Test void defaultModeRemainsMockWhenLiveIsConfiguredOrInvalid() {
        var service = mock(ReplayService.class);
        var playback = mock(Playback.class);
        var controller = new StatusController(service, playback);
        when(service.pending()).thenReturn(2L);
        for (String state : new String[]{"disabled","unconfigured","configured"}) {
            String model = state.equals("configured") ? "test-model" : null;
            String issue = state.equals("unconfigured") ? "模型地址无效" : null;
            when(playback.status()).thenReturn(new Playback.Status(state,model,issue));
            var response = controller.status("request-1");
            assertEquals(200,response.getStatusCode().value());
            assertEquals("request-1",response.getHeaders().getFirst("X-Request-ID"));
            assertEquals(new StatusController.Status(2,"mock","request-1",state,model,issue),response.getBody());
        }
    }

    @Test void safeError() {
        var service = mock(ReplayService.class);
        var playback = mock(Playback.class);
        when(service.pending()).thenThrow(new DataAccessResourceFailureException("private-input"));
        var response = new StatusController(service,playback).status("request-1");
        assertEquals(503, response.getStatusCode().value());
        assertEquals("request-1", response.getHeaders().getFirst("X-Request-ID"));
        assertFalse(response.toString().contains("private-input"));
        assertTrue(response.toString().contains("QUEUE_UNAVAILABLE"));
        verifyNoInteractions(playback);
    }

    @Test void unavailableLiveUsageIsNotReportedAsAnEmptyQueue() {
        var playback = mock(Playback.class);
        when(playback.status()).thenThrow(new DataAccessResourceFailureException("private-input"));
        var response = new StatusController(mock(ReplayService.class),playback).status("not valid");
        assertEquals(503,response.getStatusCode().value());
        assertNotEquals("not valid",response.getHeaders().getFirst("X-Request-ID"));
        assertFalse(response.toString().contains("private-input"));
        assertTrue(response.toString().contains("QUEUE_UNAVAILABLE"));
    }
}

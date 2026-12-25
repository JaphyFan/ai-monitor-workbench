package com.japhy.demo.analysis.interfaces;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.japhy.demo.analysis.Playback;
import com.japhy.demo.analysis.application.AnalysisService;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;

class StatusTest {
    @Test void defaultModeRemainsMockWhenLiveIsConfiguredOrSpent() {
        var service = mock(AnalysisService.class);
        var playback = mock(Playback.class);
        var controller = new StatusController(service, playback);
        when(service.pending()).thenReturn(2L);
        for (String state : new String[]{"disabled","unconfigured","configured","exhausted"}) {
            String model = state.equals("configured") || state.equals("exhausted") ? "test-model" : null;
            when(playback.status()).thenReturn(new Playback.Status(state,model));
            var response = controller.status("request-1");
            assertEquals(200,response.getStatusCode().value());
            assertEquals("request-1",response.getHeaders().getFirst("X-Request-ID"));
            assertEquals(new StatusController.Status(2,"mock","request-1",state,model),response.getBody());
        }
    }

    @Test void safeError() {
        var service = mock(AnalysisService.class);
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
        var response = new StatusController(mock(AnalysisService.class),playback).status("not valid");
        assertEquals(503,response.getStatusCode().value());
        assertNotEquals("not valid",response.getHeaders().getFirst("X-Request-ID"));
        assertFalse(response.toString().contains("private-input"));
        assertTrue(response.toString().contains("QUEUE_UNAVAILABLE"));
    }
}

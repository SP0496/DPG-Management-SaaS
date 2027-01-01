package com.pgmanagement.saas.modules.users.dto.request;

import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class DeleteAccountRequest {

    @Size(max = 250, message = "Deletion reason cannot exceed 250 characters")
    private String reason;

    @Override
    public String toString() {
        return "DeleteAccountRequest[redacted]";
    }
}
